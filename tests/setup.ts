// Preload do Bun (bunfig.toml [test]): garante os 33 GLBs em assets/
// antes de qualquer arquivo de teste rodar num clone limpo.
import { ensureAssets } from '../tools/restore-assets';
ensureAssets();
