import type { FlightState } from '../birds/flight';
import type { MissionCoordinator } from '../gameplay/missionCoordinator';
import type { Hud } from './hud';
import type { Menu } from './menu';
import { controlsDeviceLabel, controlsModalHtml } from './controlHints';
import { CONTROL_PRESETS, saveControlPrefs, type ControlPrefs } from './controlPresets';
import type { Input } from '../core/input';
import type { TimeOfDayMode } from '../world/dayNight';
import type { WeatherMode } from '../world/weather';
import type { TouchControls } from './touchControls';
import type { QualityPrefs } from './qualityPreferences';

interface ControlSettingsPanelOptions {
  input: Input;
  menu: Menu;
  touch: TouchControls;
  controlPrefs: ControlPrefs;
  qualityPrefs: QualityPrefs;
  saveQualityPrefs(): void;
  applyQualityPrefs(): void;
  getTimeOfDay(): TimeOfDayMode;
  setTimeOfDay(mode: TimeOfDayMode): void;
  getWeatherMode(): WeatherMode;
  setWeatherMode(mode: WeatherMode): void;
  missions: MissionCoordinator;
  isCat(): boolean;
  getFlight(): FlightState;
  hud: Hud;
  getSimTime(): number;
}

const $ = (id: string) => document.getElementById(id)!;

export function createControlSettingsPanel(options: ControlSettingsPanelOptions): () => void {
  const ctrlBtn = $('btn-pause-controls');
  const backdrop = $('controls-modal-backdrop');
  const bodyEl = $('controls-modal-body');
  const badgeEl = $('controls-device-badge');
  const closeBtn = $('btn-close-controls');
  const closeModal = () => {
    backdrop.classList.remove('open');
    backdrop.setAttribute('aria-hidden', 'true');
  };

  const renderPresetControls = (container: HTMLElement) => {
    const box = document.createElement('div');
    box.style.cssText = 'margin-bottom:12px;padding:10px;border-radius:12px;background:rgba(15,23,42,.06);display:flex;flex-direction:column;gap:8px;';
    const title = document.createElement('div');
    title.textContent = 'Modo de controle';
    title.style.cssText = 'font-weight:700;font-size:13px;';
    box.appendChild(title);
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
    for (const preset of CONTROL_PRESETS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = preset.label;
      const active = options.controlPrefs.preset === preset.id;
      button.style.cssText = `padding:6px 10px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid ${active ? '#c9611b' : '#cbd5e1'};background:${active ? '#e87a2e' : '#fff'};color:${active ? '#fff' : '#1e293b'};cursor:pointer;`;
      button.onclick = () => {
        options.controlPrefs.preset = preset.id;
        saveControlPrefs(options.controlPrefs);
        options.touch.applyPreset(preset.id);
        openControlsModal();
      };
      row.appendChild(button);
    }
    box.appendChild(row);
    const description = document.createElement('div');
    description.textContent = CONTROL_PRESETS.find(preset => preset.id === options.controlPrefs.preset)?.desc ?? '';
    description.style.cssText = 'font-size:11px;opacity:.8;';
    box.appendChild(description);
    const toggles = document.createElement('div');
    toggles.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;font-size:12px;font-weight:600;';
    const checkbox = (label: string, checked: boolean, onChange: (value: boolean) => void) => {
      const wrapper = document.createElement('label');
      wrapper.style.cssText = 'display:flex;align-items:center;gap:5px;cursor:pointer;';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = checked;
      input.onchange = () => {
        onChange(input.checked);
        saveControlPrefs(options.controlPrefs);
      };
      wrapper.appendChild(input);
      wrapper.appendChild(document.createTextNode(label));
      return wrapper;
    };
    toggles.appendChild(checkbox('Inverter Y', options.controlPrefs.invertY, value => {
      options.controlPrefs.invertY = value;
    }));
    toggles.appendChild(checkbox('Câmera volta ao acelerar', options.controlPrefs.autoRearCam, value => {
      options.controlPrefs.autoRearCam = value;
    }));
    box.appendChild(toggles);

    const qualityBox = document.createElement('div');
    qualityBox.style.cssText = 'margin-bottom:12px;padding:10px;border-radius:12px;background:rgba(15,23,42,.06);display:flex;flex-direction:column;gap:8px;';
    const qualityTitle = document.createElement('div');
    qualityTitle.textContent = 'Qualidade gráfica';
    qualityTitle.style.cssText = 'font-weight:700;font-size:13px;';
    qualityBox.appendChild(qualityTitle);
    const pills = <T extends string>(
      label: string,
      values: readonly (readonly [T, string])[],
      current: T,
      onPick: (value: T) => void,
    ) => {
      const wrapper = document.createElement('div');
      wrapper.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;font-weight:600;';
      const heading = document.createElement('span');
      heading.textContent = `${label}:`;
      heading.style.minWidth = '72px';
      wrapper.appendChild(heading);
      for (const [value, text] of values) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        const active = current === value;
        button.style.cssText = `padding:5px 9px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid ${active ? '#c9611b' : '#cbd5e1'};background:${active ? '#e87a2e' : '#fff'};color:${active ? '#fff' : '#1e293b'};cursor:pointer;`;
        button.onclick = () => {
          onPick(value);
          options.saveQualityPrefs();
          options.applyQualityPrefs();
          openControlsModal();
        };
        wrapper.appendChild(button);
      }
      return wrapper;
    };
    qualityBox.appendChild(pills('Sombras', [
      ['auto', 'Auto'], ['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa'],
    ] as const, options.qualityPrefs.mode, value => { options.qualityPrefs.mode = value; }));
    qualityBox.appendChild(pills('Distância', [
      ['curta', 'Curta'], ['padrao', 'Padrão'], ['longa', 'Longa'],
    ] as const, options.qualityPrefs.viewDistance, value => { options.qualityPrefs.viewDistance = value; }));
    qualityBox.appendChild(pills('Tráfego', [
      ['normal', 'Normal'], ['baixo', 'Baixo'], ['desligado', 'Off'],
    ] as const, options.qualityPrefs.traffic, value => { options.qualityPrefs.traffic = value; }));
    qualityBox.appendChild(pills('Horário', [
      ['auto', 'Auto'], ['dia', 'Dia'], ['entardecer', 'Tarde'], ['noite', 'Noite'],
    ] as const, options.getTimeOfDay(), options.setTimeOfDay));
    qualityBox.appendChild(pills('Clima', [
      ['limpo', 'Limpo'], ['chuva', 'Chuva'], ['arco-iris', 'Arco-íris'],
    ] as const, options.getWeatherMode(), options.setWeatherMode));

    const raceButton = document.createElement('button');
    raceButton.type = 'button';
    raceButton.textContent = options.missions.isRaceActive()
      ? 'Encerrar Corrida Aérea'
      : 'Iniciar Corrida Aérea (3 NPCs)';
    raceButton.style.cssText = 'margin-top:4px;padding:7px 12px;border-radius:999px;font-size:12px;font-weight:700;border:0;background:#0ea5e9;color:#fff;cursor:pointer;';
    raceButton.onclick = () => {
      if (options.missions.isRaceActive()) {
        options.missions.stopRace();
        options.hud.toast('Corrida encerrada', options.getSimTime());
      } else if (!options.isCat() && options.missions.startRace(
        options.getFlight().x, options.getFlight().y, options.getFlight().z, options.getFlight().heading,
      )) {
        options.hud.toast('Corrida iniciada! Passe pelos 5 anéis ciano', options.getSimTime());
      } else if (options.isCat()) {
        options.hud.toast('Escolha um pássaro para a corrida aérea', options.getSimTime());
      }
      openControlsModal();
    };
    qualityBox.appendChild(raceButton);
    container.prepend(qualityBox);
    container.prepend(box);
  };

  const openControlsModal = () => {
    const device = options.input.device;
    badgeEl.textContent = controlsDeviceLabel(device);
    bodyEl.innerHTML = controlsModalHtml(device);
    renderPresetControls(bodyEl);
    backdrop.classList.add('open');
    backdrop.setAttribute('aria-hidden', 'false');
  };

  ctrlBtn.addEventListener('click', openControlsModal);
  options.menu.onOpenControls = openControlsModal;
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop) closeModal();
  });
  return openControlsModal;
}
