import numpy as np, pickle, base64, json
V=np.load('/tmp/pombo/V2.npy'); F=np.load('/tmp/pombo/F2.npy')
colors=np.load('/tmp/pombo/colors.npy')
parts=pickle.load(open('/tmp/pombo/parts.pkl','rb')); core=parts['core']
ORDER=['body','head','wingR','wingL','tail','legR','legL']
PIV={'wingR':[0.30,0.02,0.28],'wingL':[-0.30,0.02,0.28],'head':[0.0,0.23,0.46],
     'tail':[0.0,-0.52,-0.22],'legR':[0.13,-0.62,0.16],'legL':[-0.13,-0.62,0.16],'body':[0,0,0]}
SCALE=4000
q=np.round(V*SCALE).astype('<i2')
def b64(arr): return base64.b64encode(arr.tobytes()).decode()
out=[]
out.append("// Geometria do pombo gerado (Hunyuan3D, só-forma) já processada:")
out.append("// simplificada de 10.000 p/ 2.500 triângulos (QEM), segmentada")
out.append("// (corpo/cabeça/asas/rabo/pernas, tudo do próprio modelo) e")
out.append("// pintada por face nas cores da referência. Pipeline em")
out.append("// tools/pombo-model/. Posições quantizadas Int16 (escala 4000),")
out.append("// índices Uint16 por parte, cor RGB Uint8 por face — tudo em")
out.append("// base64 pra entrar no bundle sem fetch nem loader de GLB.")
out.append("export const PIGEON_VERTS_B64 =")
s=b64(q)
for i in range(0,len(s),100): out.append(f"  '{s[i:i+100]}'"+(';' if i+100>=len(s) else ' +'))
out.append("export const PIGEON_VERT_SCALE = 4000;")
out.append("export interface PigeonPartData { pivot: [number, number, number]; tris: number; indexB64: string; colorB64: string; }")
out.append("export const PIGEON_PARTS: Record<string, PigeonPartData> = {")
total=0
for part in ORDER:
    idx=np.where(core[part])[0]
    total+=len(idx)
    corners=F[idx].astype('<u2')
    cols=np.round(colors[idx]*255).astype(np.uint8)
    out.append(f"  {part}: {{ pivot: {PIV[part]}, tris: {len(idx)},")
    out.append(f"    indexB64: '{b64(corners)}',")
    out.append(f"    colorB64: '{b64(cols)}' }},")
out.append("};")
out.append(f"export const PIGEON_TOTAL_TRIS = {total};")
open('/home/hatch/workspace/voo-de-pombo/src/birds/pigeonData.ts','w').write("\n".join(out)+"\n")
print('tris',total,'verts',len(V),'bytes',sum(len(x) for x in out))
