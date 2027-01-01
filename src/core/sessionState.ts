// Estado mutável da sessão ativa (Fase 3).
// Agrupa contadores, timers e rastreio de rua/missão que antes
// ficavam soltos no topo de src/main.ts.

export class SessionState {
  score = 0;
  activePin = -1;
  nightFactor = 0;

  lastStreetName = '';
  lastStreetToastAt = 0;
  lastMissionPosX = 0;
  lastMissionPosZ = 0;
  missionDistAcc = 0;
  inThermalToastAt = 0;

  resetTelemetry(): void {
    this.lastStreetName = '';
    this.lastStreetToastAt = 0;
    this.lastMissionPosX = 0;
    this.lastMissionPosZ = 0;
    this.missionDistAcc = 0;
    this.inThermalToastAt = 0;
  }

  reset(): void {
    this.score = 0;
    this.activePin = -1;
    this.nightFactor = 0;
    this.resetTelemetry();
  }
}
