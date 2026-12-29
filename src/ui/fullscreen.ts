// Tela cheia (build 50): botão no menu inicial e na pausa.
// Entra com a Fullscreen API no elemento raiz do documento — é o
// único elemento que contém jogo + menu + HUD + pausa (pedir tela
// cheia só no #game esconderia toda a interface). Ao entrar, trava
// a orientação em paisagem (widescreen); ao sair, destrava.
//
// Navegador sem suporte (iPhone Safari não tem fullscreen de
// elemento): o botão some da tela e o caminho é instalar como app
// pela tela inicial (PWA, ver pwa/manifest.webmanifest). Já
// instalado e aberto em tela cheia/standalone, o botão também some:
// não há o que alternar.
export interface FullscreenElementLike {
  requestFullscreen?: (options?: { navigationUI?: string }) => Promise<void> | void;
}
export interface FullscreenDocumentLike {
  fullscreenElement: unknown;
  fullscreenEnabled?: boolean;
  documentElement: FullscreenElementLike;
  exitFullscreen?: () => Promise<void> | void;
  addEventListener?: (type: string, listener: () => void) => void;
}
export interface OrientationLike {
  lock?: (orientation: string) => Promise<void> | void;
  unlock?: () => void;
}

export type FullscreenResult = 'entered' | 'exited' | 'unsupported' | 'failed';

export function fullscreenSupported(doc: FullscreenDocumentLike): boolean {
  return typeof doc.documentElement.requestFullscreen === 'function'
    && doc.fullscreenEnabled !== false;
}

export function isFullscreen(doc: FullscreenDocumentLike): boolean {
  return Boolean(doc.fullscreenElement);
}

// Já rodando como app instalado (display fullscreen/standalone)?
export function isStandaloneDisplay(
  matchMediaFn: ((query: string) => { matches: boolean }) | undefined,
  navigatorStandalone: boolean | undefined,
): boolean {
  if (navigatorStandalone) return true;
  if (!matchMediaFn) return false;
  return matchMediaFn('(display-mode: fullscreen)').matches
    || matchMediaFn('(display-mode: standalone)').matches;
}

export function fullscreenButtonLabel(active: boolean): string {
  return active ? '⛶ Sair da tela cheia' : '⛶ Tela cheia';
}

async function lockLandscape(orientation: OrientationLike | undefined): Promise<void> {
  // Desktop e iOS não travam orientação: falhar aqui não desfaz a
  // tela cheia, só deixa o giro por conta do aparelho.
  try { await orientation?.lock?.('landscape'); } catch { /* sem trava */ }
}

function unlockOrientation(orientation: OrientationLike | undefined): void {
  try { orientation?.unlock?.(); } catch { /* já destravado */ }
}

export async function toggleFullscreen(
  doc: FullscreenDocumentLike,
  orientation?: OrientationLike,
): Promise<FullscreenResult> {
  if (isFullscreen(doc)) {
    unlockOrientation(orientation);
    try {
      await doc.exitFullscreen?.();
      return 'exited';
    } catch {
      return 'failed';
    }
  }
  if (!fullscreenSupported(doc)) return 'unsupported';
  const root = doc.documentElement;
  try {
    // navigationUI: 'hide' pede pra esconder a barra do navegador;
    // navegador que não conhece a opção pode lançar — tenta sem.
    try {
      await root.requestFullscreen!({ navigationUI: 'hide' });
    } catch {
      await root.requestFullscreen!();
    }
  } catch {
    return 'failed';
  }
  await lockLandscape(orientation);
  return 'entered';
}

export interface FullscreenButtonLike {
  textContent: string | null;
  style: { display: string };
  dataset?: { iconOnly?: string };
  setAttribute: (name: string, value: string) => void;
  addEventListener: (type: string, listener: () => void) => void;
}

// Liga os botões (menu + pausa) no mesmo estado: rótulo acompanha
// entrar/sair por qualquer caminho (botão, Esc, gesto do sistema),
// e onChange avisa o main pra redimensionar o canvas/HUD.
export function wireFullscreenButtons(
  buttons: FullscreenButtonLike[],
  opts: {
    doc?: FullscreenDocumentLike;
    orientation?: OrientationLike;
    standalone?: boolean;
    onChange?: (active: boolean) => void;
  } = {},
): () => void {
  const doc = opts.doc ?? (document as unknown as FullscreenDocumentLike);
  const orientation = opts.orientation
    ?? (typeof screen !== 'undefined' ? (screen.orientation as OrientationLike) : undefined);
  const standalone = opts.standalone ?? (typeof window !== 'undefined'
    ? isStandaloneDisplay(
        window.matchMedia?.bind(window),
        (navigator as { standalone?: boolean }).standalone,
      )
    : false);
  const usable = fullscreenSupported(doc) && !standalone;

  const refresh = () => {
    const active = isFullscreen(doc);
    for (const btn of buttons) {
      btn.style.display = usable ? '' : 'none';
      // Build 86: na pausa o botão é só ícone — estado vai no
      // aria-pressed/label, sem apagar o SVG com textContent.
      if (btn.dataset?.iconOnly) {
        btn.setAttribute('aria-label',
          active ? 'Sair da tela cheia' : 'Tela cheia');
        btn.setAttribute('title',
          active ? 'Sair da tela cheia' : 'Tela cheia');
      } else {
        btn.textContent = fullscreenButtonLabel(active);
      }
      btn.setAttribute('aria-pressed', String(active));
    }
  };

  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      void toggleFullscreen(doc, orientation).then(result => {
        if (result === 'failed' && !btn.dataset?.iconOnly) {
          // Feedback no próprio botão (toast ficaria atrás do menu/pausa).
          btn.textContent = '⛶ Não deu pra abrir';
          setTimeout(refresh, 2600);
        } else {
          refresh();
        }
      });
    });
  }
  doc.addEventListener?.('fullscreenchange', () => {
    if (!isFullscreen(doc)) unlockOrientation(orientation);
    refresh();
    opts.onChange?.(isFullscreen(doc));
  });
  refresh();
  return refresh;
}
