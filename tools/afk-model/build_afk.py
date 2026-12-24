#!/usr/bin/env python3
# Pipeline AFK (build 23): converte os GLBs rigados pelo afk.ai
# (referencias/afk/{pombo,pedestre}-afk.glb, modelos ORIGINAIS
# bonitões de 10.000 tri, sem redução) pros dados embutidos do
# bundle (src/afk/afkData.ts), no mesmo espírito dos outros
# pipelines: sem fetch nem loader de GLB em runtime.
#
# Achados que moldam este pipeline (medidos, ver README):
# - A malha AFK é IDÊNTICA à original do Hunyuan (mesmos
#   vértices/faces), então a pintura reaproveita os pipelines
#   existentes: paint_vertices (aves) e paint_pedestre (classes).
# - Pedestre: pesos funcionais; recortamos 8 clips dos 193.
# - Pombo: os pesos do AFK ZERAM todos os ossos de asa/pena
#   (corpo ficou com ossos de rabo/bico) — no Flap a asa não
#   mexe. Exportamos os pesos originais (comparação honesta) E
#   pesos reparados por região (segmentação nossa + parâmetro
#   ao longo da asa), com o painel da asa reposicionado em
#   runtime pra linha da cadeia de ossos (o esqueleto AFK
#   assume asa horizontal; nosso modelo tem asa levantada em V).
# - Corvo/gaivota: transferência do rig do pombo pras malhas
#   do jogo (pesos reparados alinhados aos vértices atuais).
# - Clips: trilhas de ossos sem peso (penas/dedos) e estáticas
#   são podadas; chaves simplificadas com erro < ~0,35°;
#   quaternions Int16, tempos Uint16 ms.
# Uso: python3 tools/afk-model/build_afk.py
import base64, collections, importlib.util, json, math, os, re, struct
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')


def loadmod(name, rel):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, rel))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


birds = loadmod('build_birds', 'tools/bird-model/build_birds.py')
props = loadmod('build_props', 'tools/prop-model/build_props.py')


def resolve(rel):
    for cand in (os.path.join(ROOT, rel),
                 os.path.join(ROOT, '..', 'voo-de-pombo', rel)):
        if os.path.exists(cand):
            return cand
    raise FileNotFoundError(rel)


# ---------- leitura de GLB rigado ----------
class Rig:
    def __init__(self, path):
        d = open(path, 'rb').read()
        assert d[:4] == b'glTF'
        ln = struct.unpack('<I', d[12:16])[0]
        self.g = json.loads(d[20:20 + ln])
        off = 20 + ln
        bln = struct.unpack('<I', d[off:off + 4])[0]
        self.buf = d[off + 8:off + 8 + bln]
        prim = self.g['meshes'][0]['primitives'][0]
        self.pos = self.acc(prim['attributes']['POSITION']).astype(float)
        self.joints = self.acc(prim['attributes']['JOINTS_0']).astype(int)
        self.weights = self.acc(prim['attributes']['WEIGHTS_0']).astype(float)
        self.idx = self.acc(prim['indices']).astype(int).reshape(-1, 3)
        self.joint_nodes = self.g['skins'][0]['joints']
        self.ibm = self.acc(self.g['skins'][0]['inverseBindMatrices']) \
            .astype(float).reshape(-1, 4, 4).transpose(0, 2, 1)
        self.parent = {}
        for i, n in enumerate(self.g['nodes']):
            for c in n.get('children', []):
                self.parent[c] = i
        self.names = {i: n.get('name', '') for i, n in enumerate(self.g['nodes'])}
        self.joint_index = {self.names[n]: j for j, n in enumerate(self.joint_nodes)}

    def acc(self, i):
        a = self.g['accessors'][i]
        bv = self.g['bufferViews'][a['bufferView']]
        dt = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}[a['componentType']]
        nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = bv.get('byteStride')
        if stride and stride != np.dtype(dt).itemsize * nc:
            raw = np.frombuffer(self.buf, dtype=np.uint8,
                                count=a['count'] * stride, offset=start)
            raw = raw.reshape(a['count'], stride)
            return raw[:, :np.dtype(dt).itemsize * nc].copy() \
                .view(dt).reshape(a['count'], nc)
        return np.frombuffer(self.buf, dtype=dt, count=a['count'] * nc,
                             offset=start).reshape(a['count'], nc).copy()

    def rest_local(self, i):
        n = self.g['nodes'][i]
        return (np.array(n.get('translation', [0, 0, 0]), float),
                np.array(n.get('rotation', [0, 0, 0, 1]), float))

    def world_mats(self):
        W = {}

        def compute(i):
            if i in W:
                return W[i]
            t, q = self.rest_local(i)
            M = np.eye(4)
            M[:3, :3] = quat_mat(q)
            M[:3, 3] = t
            p = self.parent.get(i)
            if p is not None:
                M = compute(p) @ M
            W[i] = M
            return M

        for i in range(len(self.g['nodes'])):
            compute(i)
        return W

    def bones_table(self):
        # [nome, pai (índice na lista de ossos ou -1), t, q]
        node_to_joint = {n: j for j, n in enumerate(self.joint_nodes)}
        out = []
        for node in self.joint_nodes:
            p = self.parent.get(node)
            t, q = self.rest_local(node)
            out.append((self.names[node], node_to_joint.get(p, -1), t, q))
        return out


def quat_mat(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mat_quat(M):
    tr = np.trace(M)
    if tr > 0:
        s = math.sqrt(tr + 1) * 2
        return np.array([(M[2, 1] - M[1, 2]) / s, (M[0, 2] - M[2, 0]) / s,
                         (M[1, 0] - M[0, 1]) / s, 0.25 * s])
    i = int(np.argmax(np.diag(M)))
    if i == 0:
        s = math.sqrt(1 + M[0, 0] - M[1, 1] - M[2, 2]) * 2
        return np.array([0.25 * s, (M[0, 1] + M[1, 0]) / s,
                         (M[0, 2] + M[2, 0]) / s, (M[2, 1] - M[1, 2]) / s])
    if i == 1:
        s = math.sqrt(1 + M[1, 1] - M[0, 0] - M[2, 2]) * 2
        return np.array([(M[0, 1] + M[1, 0]) / s, 0.25 * s,
                         (M[1, 2] + M[2, 1]) / s, (M[0, 2] - M[2, 0]) / s])
    s = math.sqrt(1 + M[2, 2] - M[0, 0] - M[1, 1]) * 2
    return np.array([(M[0, 2] + M[2, 0]) / s, (M[1, 2] + M[2, 1]) / s,
                     0.25 * s, (M[1, 0] - M[0, 1]) / s])


def slerp(q0, q1, u):
    q0 = q0 / np.linalg.norm(q0)
    q1 = q1 / np.linalg.norm(q1)
    d = float(q0 @ q1)
    if d < 0:
        q1, d = -q1, -d
    if d > 0.9995:
        q = q0 + u * (q1 - q0)
        return q / np.linalg.norm(q)
    th = math.acos(min(1, d))
    return (math.sin((1 - u) * th) * q0 + math.sin(u * th) * q1) / math.sin(th)


def quat_angle(q0, q1):
    d = abs(float((q0 / np.linalg.norm(q0)) @ (q1 / np.linalg.norm(q1))))
    return 2 * math.acos(min(1, d))


# ---------- pesos reparados por região (aves) ----------
OWNER_ORDER = ['body', 'head', 'wingRInner', 'wingROuter', 'wingLInner',
               'wingLOuter', 'tail', 'legR', 'legL']


def owner_of(V, F, core):
    votes = [collections.Counter() for _ in range(len(V))]
    for part, mask in core.items():
        for fi in np.where(mask)[0]:
            for v in F[fi]:
                votes[v][part] += 1
    return np.array([c.most_common(1)[0][0] if c else 'body'
                     for c in votes], dtype=object)


def gauss(u, centers, sigma=0.34):
    return np.exp(-((u[:, None] - np.array(centers)[None, :]) / sigma) ** 2)


def repaired_weights(rig, V, F, owner, cfg):
    """Pesos por região usando a segmentação nossa: asa pelo
    parâmetro s ao longo do painel (ponta rígida no wing_3/4),
    cabeça/bico, corpo pela altura, rabo e pernas idem. Suaviza
    por difusão nas arestas antes de fechar a asa."""
    ji = rig.joint_index
    nb = len(rig.joint_nodes)
    full = np.zeros((len(V), nb))

    def add(mask, names, W):
        for i, name in enumerate(names):
            full[mask, ji[name]] += W[:, i]

    for side, pre, S in [(1, 'wingR', 'R'), (-1, 'wingL', 'L')]:
        sh = np.array([side * cfg['shoulder'][0], cfg['shoulder'][1],
                       cfg['shoulder'][2]], float)
        u = np.array([side * cfg['wing_u'][0], cfg['wing_u'][1],
                      cfg['wing_u'][2]], float)
        u /= np.linalg.norm(u)
        s = (V - sh) @ u
        inner = owner == pre + 'Inner'
        outer = owner == pre + 'Outer'
        if inner.any():
            uu = np.clip(s[inner] / cfg['elbow_s'], 0, 1)
            add(inner, [f'wing_1_{S}', f'wing_2_{S}', 'spine_1'],
                np.column_stack([(1 - uu) ** 1.5, uu ** 1.5,
                                 (1 - uu) ** 2 * 0.5]))
        if outer.any():
            smax = max(s[outer].max(), cfg['elbow_s'] + 0.1)
            uu = np.clip((s[outer] - cfg['elbow_s']) / (smax - cfg['elbow_s']),
                         0, 1)
            add(outer, [f'wing_3_{S}', f'wing_4_{S}'],
                np.column_stack([1 - 0.45 * uu, 0.45 * uu]))
    mask = owner == 'head'
    if mask.any():
        P = V[mask]
        center = np.array(cfg['head_center'], float)
        fwd = np.array(cfg['beak_tip'], float) - center
        fwd[1] = 0
        fwd /= np.linalg.norm(fwd)
        along = (P - center) @ fwd
        beak = np.clip((along - 0.14) / 0.16, 0, 1)
        neck = np.clip((0.30 - P[:, 1]) / 0.25, 0, 1)
        add(mask, ['head', 'mouth_upper', 'mouth_lower', 'spine_3'],
            np.column_stack([np.ones(len(P)), beak * 1.4, beak * 0.7,
                             neck * 0.8]))
    mask = owner == 'body'
    if mask.any():
        P = V[mask]
        u = np.clip((P[:, 1] + 0.55) / 1.0, 0, 1)
        add(mask, ['hips', 'spine_0', 'spine_1', 'spine_2', 'spine_3',
                   'tail_1'],
            np.hstack([gauss(u, [0.05, 0.3, 0.55, 0.78, 1.0], 0.30),
                       np.clip((-P[:, 2] - 0.1) / 0.3, 0, 1)[:, None] * 0.8]))
    mask = owner == 'tail'
    if mask.any():
        P = V[mask]
        u = np.clip((-P[:, 2] - 0.30) / 0.5, 0, 1)
        add(mask, ['tail_1', 'tail_2', 'tail_3', 'tail_tip', 'hips'],
            np.hstack([gauss(u, [0, 0.4, 0.75, 1.0], 0.32),
                       (1 - u)[:, None] * 0.5]))
    for part, S in [('legL', 'L'), ('legR', 'R')]:
        mask = owner == part
        if mask.any():
            P = V[mask]
            u = np.clip((-P[:, 1] - 0.55) / 0.4, 0, 1)
            add(mask, [f'UpperLeg_{S}', f'LowerLeg_{S}', f'AnkleLeg_{S}',
                       f'Foot_{S}', f'Toes_{S}'],
                gauss(u, [0, 0.35, 0.62, 0.85, 1.0], 0.30))
    ssum = full.sum(1)
    full[ssum <= 1e-9, ji['hips']] = 1
    full /= full.sum(1)[:, None]
    # Difusão curta (sem reabrir a asa: ela já nasce fechada por
    # região; a difusão só amacia as fronteiras corpo/cabeça).
    wing_mask = np.isin(owner, ['wingRInner', 'wingROuter',
                                'wingLInner', 'wingLOuter'])
    adj = [set() for _ in range(len(V))]
    for a, b, c in F:
        adj[a].update([b, c])
        adj[b].update([a, c])
        adj[c].update([a, b])
    for _ in range(4):
        nxt = full.copy()
        for v in range(len(V)):
            if adj[v] and not wing_mask[v]:
                nxt[v] = full[v] * 0.6 + full[list(adj[v])].mean(0) * 0.4
        full = nxt
    joints = np.zeros((len(V), 4), int)
    weights = np.zeros((len(V), 4))
    for v in range(len(V)):
        top = np.argsort(-full[v])[:4]
        w = full[v][top]
        joints[v] = top
        weights[v] = w / w.sum()
    return joints, weights


# ---------- malha do jogo (corvo/gaivota) a partir do TS ----------
def read_game_bird(prefix, path):
    text = open(os.path.join(ROOT, path)).read()

    def b64_of(const):
        m = re.search(const + r'\s*=\s*((?:\s*\'[^\']*\'\s*\+?)+);', text)
        assert m, const
        return ''.join(re.findall(r"'([^']*)'", m.group(1)))

    verts = np.frombuffer(base64.b64decode(b64_of(prefix + '_VERTS_B64')),
                          dtype='<i2').astype(float).reshape(-1, 3) / 4000
    parts = {}
    for name in OWNER_ORDER:
        m = re.search(name + r": \{ pivot: \[[^\]]*\], tris: \d+,\s*"
                      r"indexB64: '([^']*)' \}", text)
        assert m, name
        parts[name] = np.frombuffer(base64.b64decode(m.group(1)),
                                    dtype='<u2').astype(int).reshape(-1, 3)
    # União sem duplicados (mesma regra do runtime) + dono por
    # prioridade de parte (ponta > ombro > cabeça > rabo > perna).
    seen = set()
    tris = []
    for name in OWNER_ORDER:
        for a, b, c in parts[name]:
            key = tuple(sorted((int(a), int(b), int(c))))
            if key in seen or len(set(key)) < 3:
                continue
            seen.add(key)
            tris.append((a, b, c))
    owner = np.full(len(verts), 'body', dtype=object)
    for name in ['legR', 'legL', 'tail', 'head', 'wingRInner', 'wingLInner',
                 'wingROuter', 'wingLOuter']:
        owner[np.unique(parts[name])] = name
    return verts, np.array(tris), owner


# ---------- clips: poda + simplificação + quantização ----------
def simplify_rot(times, quats, tol=0.006):
    # Subdivisão recursiva: garante erro <= tol em TODAS as
    # chaves originais (o guloso acumulava até 5°).
    keep = {0, len(times) - 1}
    stack = [(0, len(times) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        worst, worst_i = tol, -1
        for i in range(a + 1, b):
            u = (times[i] - times[a]) / max(times[b] - times[a], 1e-9)
            err = quat_angle(slerp(quats[a], quats[b], u), quats[i])
            if err > worst:
                worst, worst_i = err, i
        if worst_i >= 0:
            keep.add(worst_i)
            stack.append((a, worst_i))
            stack.append((worst_i, b))
    return sorted(keep)


def simplify_trans(times, vals, tol=0.002):
    keep = {0, len(times) - 1}
    stack = [(0, len(times) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        worst, worst_i = tol, -1
        for i in range(a + 1, b):
            u = (times[i] - times[a]) / max(times[b] - times[a], 1e-9)
            err = np.linalg.norm(vals[a] * (1 - u) + vals[b] * u - vals[i])
            if err > worst:
                worst, worst_i = err, i
        if worst_i >= 0:
            keep.add(worst_i)
            stack.append((a, worst_i))
            stack.append((worst_i, b))
    return sorted(keep)


def extract_clips(rig, clip_names, used_bones):
    """Retorna (meta, times_u16, quats_i16, trans_i16, stats)."""
    node_to_joint = {n: j for j, n in enumerate(rig.joint_nodes)}
    meta = []
    all_times, all_quats, all_trans = [], [], []
    stats = {'keys_in': 0, 'keys_out': 0, 'tracks_in': 0, 'tracks_out': 0}
    by_name = {a['name']: a for a in rig.g['animations']}
    for name in clip_names:
        anim = by_name[name]
        dur = 0.0
        rot_tracks, trans_track = [], None
        for ch in anim['channels']:
            s = anim['samplers'][ch['sampler']]
            times = rig.acc(s['input']).ravel().astype(float)
            vals = rig.acc(s['output']).astype(float)
            dur = max(dur, float(times.max()))
            bone = node_to_joint.get(ch['target']['node'])
            if bone is None or bone not in used_bones:
                continue
            stats['tracks_in'] += 1
            stats['keys_in'] += len(times)
            if ch['target']['path'] == 'rotation':
                _, rest_q = rig.rest_local(ch['target']['node'])
                if max(quat_angle(q, rest_q) for q in vals) < 0.001:
                    continue  # estática na pose de repouso
                keep = simplify_rot(times, vals)
                t_start = sum(len(x) for x in all_times)
                q_start = sum(len(x) for x in all_quats)
                all_times.append(np.round(times[keep] * 1000).astype('<u2'))
                all_quats.append(np.round(
                    np.clip(vals[keep], -1, 1) * 32767).astype('<i2'))
                rot_tracks.append([bone, t_start, q_start, len(keep)])
                stats['tracks_out'] += 1
                stats['keys_out'] += len(keep)
            elif ch['target']['path'] == 'translation':
                rest_t, _ = rig.rest_local(ch['target']['node'])
                if np.abs(vals - rest_t).max() < 0.001:
                    continue
                keep = simplify_trans(times, vals)
                t_start = sum(len(x) for x in all_times)
                v_start = sum(len(x) for x in all_trans)
                all_times.append(np.round(times[keep] * 1000).astype('<u2'))
                all_trans.append(np.round(vals[keep] * 1000).astype('<i2'))
                trans_track = [bone, t_start, v_start, len(keep)]
                stats['tracks_out'] += 1
                stats['keys_out'] += len(keep)
        meta.append({'name': name, 'duration': round(dur, 4),
                     'rot': rot_tracks, 'trans': trans_track})
    times = np.concatenate(all_times) if all_times else np.zeros(0, '<u2')
    quats = np.vstack(all_quats) if all_quats else np.zeros((0, 4), '<i2')
    trans = np.vstack(all_trans) if all_trans else np.zeros((0, 3), '<i2')
    return meta, times, quats, trans, stats


def used_bone_set(rig, weight_sets):
    mass = np.zeros(len(rig.joint_nodes))
    for joints, weights in weight_sets:
        for k in range(4):
            np.add.at(mass, joints[:, k], weights[:, k])
    used = {j for j in range(len(mass)) if mass[j] > 0.01}
    bones = rig.bones_table()
    for j in list(used):  # ancestrais entram (movem os filhos)
        p = bones[j][1]
        while p >= 0:
            used.add(p)
            p = bones[p][1]
    return used, mass


# ---------- olhos presos ao osso da cabeça ----------
def eye_local(rig, bone_name, center, direction):
    W = rig.world_mats()
    node = {v: k for k, v in rig.names.items()}[bone_name]
    inv = np.linalg.inv(W[node])
    local_pos = (inv @ np.append(center, 1))[:3]
    d = np.array(direction, float)
    d /= np.linalg.norm(d)
    # quaternion mundo que aponta +z pra direção do olho
    z = np.array([0, 0, 1.0])
    axis = np.cross(z, d)
    if np.linalg.norm(axis) < 1e-9:
        q_world = np.array([0, 0, 0, 1.0])
    else:
        axis /= np.linalg.norm(axis)
        ang = math.acos(np.clip(z @ d, -1, 1))
        q_world = np.append(axis * math.sin(ang / 2), math.cos(ang / 2))
    q_head = mat_quat(W[node][:3, :3])
    q_head_inv = np.append(-q_head[:3], q_head[3])
    # q_local = q_head^-1 * q_world
    x1, y1, z1, w1 = q_head_inv
    x2, y2, z2, w2 = q_world
    q_local = np.array([
        w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
        w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
        w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
        w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2])
    return local_pos, q_local / np.linalg.norm(q_local)


# ---------- emissão TS ----------
def b64(arr):
    return base64.b64encode(np.ascontiguousarray(arr).tobytes()).decode()


def b64_const(out, name, data):
    out.append(f'export const {name} =')
    for i in range(0, len(data), 100):
        end = ';' if i + 100 >= len(data) else ' +'
        out.append(f"  '{data[i:i + 100]}'{end}")


def quant_weights(joints, weights):
    q = np.round(np.clip(weights, 0, 1) * 255).astype(np.uint8)
    return joints.astype(np.uint8), q


BIRD_CLIPS = ['Flap', 'Glide', 'Idle', 'Rest Pose', 'Walk', 'Hop', 'Peck',
              'Look Around', 'Preen', 'Take Off', 'Bathe', 'Death',
              'Dive Bomb', 'Fluff Shake', 'Hit', 'Hover', 'Land', 'Sing',
              'Sleep']
PED_CLIPS = ['Walk', 'Walk_Female', 'Jog', 'Idle_A', 'Idle_Subtle',
             'Idle_TalkingPhone', 'Sitting_Idle', 'Rest Pose']
# Olhos no espaço do modelo (centro, direção) — mesmos centros
# medidos das configs do jogo (pigeonModel/generatedModel).
BIRD_EYES = {
    'pombo': [([-0.126, 0.489, 0.679], [-0.060, 0.097, 0.993]),
              ([-0.324, 0.461, 0.533], [-0.937, -0.053, 0.346])],
    'corvo': [([-0.094, 0.484, 0.735], [-0.019, 0.108, 0.994]),
              ([-0.321, 0.518, 0.549], [-0.946, 0.217, 0.241])],
    'gaivota': [([-0.149, 0.455, 0.667], [-0.237, 0.093, 0.967]),
                ([-0.317, 0.445, 0.483], [-0.999, 0.012, 0.044])],
}
PED_EYES = [([0.161, 0.529, 0.339], [0.30, 0.05, 1.0]),
            ([-0.161, 0.529, 0.339], [-0.30, 0.05, 1.0])]
PED_BROWS = [([0.166, 0.672, 0.322], [0.25, 0.1, 1.0]),
             ([-0.166, 0.672, 0.322], [-0.25, 0.1, 1.0])]


def main():
    bird = Rig(resolve('referencias/afk/pombo-afk.glb'))
    ped = Rig(resolve('referencias/afk/pedestre-afk.glb'))
    for rig, label in [(bird, 'pombo'), (ped, 'pedestre')]:
        W = rig.world_mats()
        err = max(np.abs(np.linalg.inv(W[node]) - rig.ibm[j]).max()
                  for j, node in enumerate(rig.joint_nodes))
        print(f'{label}: {len(rig.pos)} verts, {len(rig.idx)} tri, '
              f'{len(rig.joint_nodes)} ossos, IBM vs inversa do repouso '
              f'erro máx {err:.2e}')
        assert err < 1e-4

    # --- pombo: pintura + dono + pesos originais/reparados
    cfg = birds.CONFIGS['pombo']
    core = birds.core_masks(bird.pos, bird.idx, cfg)
    colors = birds.paint_vertices('pombo', bird.pos, bird.idx, core, cfg)
    owner = owner_of(bird.pos, bird.idx, core)
    rep_j, rep_w = repaired_weights(bird, bird.pos, bird.idx, owner, cfg)
    mass_orig = np.zeros(len(bird.joint_nodes))
    for k in range(4):
        np.add.at(mass_orig, bird.joints[:, k], bird.weights[:, k])
    wing_bones = [n for n in bird.joint_index if n.startswith('wing')]
    print('pombo AFK: massa de peso nos ossos de asa (original) =',
          round(sum(mass_orig[bird.joint_index[n]] for n in wing_bones), 3),
          '| reparado =',
          round(sum(np.bincount(rep_j.ravel(), weights=rep_w.ravel(),
                                 minlength=len(mass_orig))[bird.joint_index[n]]
                    for n in wing_bones), 1))

    # --- transferência corvo/gaivota (malha atual do jogo)
    transfers = {}
    for species, prefix, path in [
            ('corvo', 'CROW', 'src/birds/crowData.ts'),
            ('gaivota', 'GULL', 'src/birds/gullData.ts')]:
        V, F, own = read_game_bird(prefix, path)
        j, w = repaired_weights(bird, V, F, own, birds.CONFIGS[species])
        transfers[species] = (V, F, own, j, w)
        print(f'{species}: transferência em {len(V)} verts / {len(F)} tri '
              f'(união do jogo)')

    used_bird, _ = used_bone_set(bird, [(bird.joints, bird.weights),
                                        (rep_j, rep_w),
                                        (transfers['corvo'][3],
                                         transfers['corvo'][4]),
                                        (transfers['gaivota'][3],
                                         transfers['gaivota'][4])])
    bird_meta, bird_times, bird_quats, bird_trans, st = extract_clips(
        bird, BIRD_CLIPS, used_bird)
    print(f"clips ave: trilhas {st['tracks_out']}/{st['tracks_in']}, "
          f"chaves {st['keys_out']}/{st['keys_in']}")

    # --- pedestre: classes de cor + clips recortados
    classes, palette = props.paint_pedestre(
        ped.pos, ped.idx, np.zeros(len(ped.idx), int))
    used_ped, mass_ped = used_bone_set(ped, [(ped.joints, ped.weights)])
    ped_meta, ped_times, ped_quats, ped_trans, st = extract_clips(
        ped, PED_CLIPS, used_ped)
    print(f"clips pedestre: trilhas {st['tracks_out']}/{st['tracks_in']}, "
          f"chaves {st['keys_out']}/{st['keys_in']} "
          f"(8 de 193 clips)")

    out = []
    out.append('// Dados AFK (build 23): modelos ORIGINAIS completos')
    out.append('// (10.000 tri, sem redução) rigados pelo afk.ai,')
    out.append('// pintados pelos pipelines do jogo e embutidos em')
    out.append('// base64 (sem fetch/loader). Gerado por')
    out.append('// tools/afk-model/build_afk.py — não editar à mão.')
    out.append('// Ossos: [nome, pai, tx,ty,tz, qx,qy,qz,qw] (repouso).')
    out.append('// Clips: trilhas [osso, inícioTempos, inícioValores,')
    out.append('// chaves]; tempos Uint16 ms, quats Int16/32767,')
    out.append('// translação Int16/1000.')
    out.append('export type AfkBone = [string, number, number, number,')
    out.append('  number, number, number, number, number];')
    out.append('export interface AfkClipMeta { name: string;')
    out.append('  duration: number; rot: number[][];')
    out.append('  trans: number[] | null; }')
    out.append('')

    def emit_bones(const, rig):
        rows = []
        for name, parent, t, q in rig.bones_table():
            nums = ', '.join(f'{v:.6f}' for v in list(t) + list(q))
            rows.append(f"  ['{name}', {parent}, {nums}],")
        out.append(f'export const {const}: AfkBone[] = [')
        out.extend(rows)
        out.append('];')

    def emit_clips(prefix, meta, times, quats, trans):
        out.append(f'export const {prefix}_CLIPS: AfkClipMeta[] = '
                   + json.dumps(meta) + ';')
        b64_const(out, prefix + '_CLIP_TIMES_B64', b64(times))
        b64_const(out, prefix + '_CLIP_QUATS_B64', b64(quats))
        b64_const(out, prefix + '_CLIP_TRANS_B64', b64(trans))

    emit_bones('AFK_BIRD_BONES', bird)
    emit_clips('AFK_BIRD', bird_meta, bird_times, bird_quats, bird_trans)
    emit_bones('AFK_PED_BONES', ped)
    emit_clips('AFK_PED', ped_meta, ped_times, ped_quats, ped_trans)

    # Pombo AFK: geometria original + pintura + dois conjuntos
    # de pesos + dono por vértice (reposiciona a asa no reparado).
    b64_const(out, 'AFK_PIGEON_VERTS_B64',
              b64(np.round(bird.pos * 4000).astype('<i2')))
    b64_const(out, 'AFK_PIGEON_COLORS_B64',
              b64(np.round(colors).astype(np.uint8)))
    b64_const(out, 'AFK_PIGEON_INDEX_B64', b64(bird.idx.astype('<u2')))
    oj, ow = quant_weights(bird.joints, bird.weights)
    b64_const(out, 'AFK_PIGEON_JOINTS_ORIG_B64', b64(oj))
    b64_const(out, 'AFK_PIGEON_WEIGHTS_ORIG_B64', b64(ow))
    rj, rw = quant_weights(rep_j, rep_w)
    b64_const(out, 'AFK_PIGEON_JOINTS_REP_B64', b64(rj))
    b64_const(out, 'AFK_PIGEON_WEIGHTS_REP_B64', b64(rw))
    owner_idx = np.array([OWNER_ORDER.index(o) for o in owner], np.uint8)
    b64_const(out, 'AFK_PIGEON_OWNER_B64', b64(owner_idx))
    out.append(f'export const AFK_PIGEON_VERTS = {len(bird.pos)};')
    out.append(f'export const AFK_PIGEON_TRIS = {len(bird.idx)};')

    for species, const in [('corvo', 'AFK_CROW'), ('gaivota', 'AFK_GULL')]:
        V, F, own, j, w = transfers[species]
        qj, qw = quant_weights(j, w)
        b64_const(out, const + '_JOINTS_B64', b64(qj))
        b64_const(out, const + '_WEIGHTS_B64', b64(qw))
        out.append(f'export const {const}_VERTS = {len(V)};')

    # Pedestre AFK: geometria original + classe por face.
    b64_const(out, 'AFK_PED_VERTS_B64',
              b64(np.round(ped.pos * 4000).astype('<i2')))
    b64_const(out, 'AFK_PED_INDEX_B64', b64(ped.idx.astype('<u2')))
    b64_const(out, 'AFK_PED_CLASS_B64', b64(classes.astype(np.uint8)))
    pj, pw = quant_weights(ped.joints, ped.weights)
    b64_const(out, 'AFK_PED_JOINTS_B64', b64(pj))
    b64_const(out, 'AFK_PED_WEIGHTS_B64', b64(pw))
    pal = ', '.join("{ name: '%s', color: 0x%06x }" % (n, c)
                    for n, c in palette)
    out.append(f'export const AFK_PED_PALETTE = [{pal}];')
    out.append(f'export const AFK_PED_VERTS = {len(ped.pos)};')
    out.append(f'export const AFK_PED_TRIS = {len(ped.idx)};')

    # Olhos/sobrancelhas no referencial do osso da cabeça:
    # [px,py,pz, qx,qy,qz,qw] por olho.
    def emit_eyes(const, rig, eyes):
        rows = []
        for center, direction in eyes:
            p, q = eye_local(rig, 'head', np.array(center, float), direction)
            rows.append('  [' + ', '.join(f'{v:.6f}'
                                          for v in list(p) + list(q)) + '],')
        out.append(f'export const {const}: number[][] = [')
        out.extend(rows)
        out.append('];')

    emit_eyes('AFK_PIGEON_EYES', bird, BIRD_EYES['pombo'])
    emit_eyes('AFK_CROW_EYES', bird, BIRD_EYES['corvo'])
    emit_eyes('AFK_GULL_EYES', bird, BIRD_EYES['gaivota'])
    emit_eyes('AFK_PED_EYES', ped, PED_EYES)
    emit_eyes('AFK_PED_BROWS', ped, PED_BROWS)

    path = os.path.join(ROOT, 'src/afk/afkData.ts')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'w').write('\n'.join(out) + '\n')
    print('escrito src/afk/afkData.ts',
          round(os.path.getsize(path) / 1024), 'KB')


if __name__ == '__main__':
    main()
