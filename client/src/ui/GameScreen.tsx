import React, { useEffect, useRef, useState } from 'react';
import {
  ALL_LEVELS,
  getLevelById,
  type Difficulty,
  type GameSettings,
  type LevelId,
  type PuzzleDef,
} from '@backrooms/shared';
import { GameEngine, type HudSnapshot } from '../engine/GameEngine.js';
import type { MultiplayerClient } from '../multiplayer/MultiplayerClient.js';
import { UZ } from '../localization/uz.js';

interface GameScreenProps {
  levelId: LevelId;
  difficulty: Difficulty;
  settings: GameSettings;
  mpClient: MultiplayerClient | null;
  spawnIndex: number;
  onExitToMenu: () => void;
  onAdvanceLevel: (nextLevelId: LevelId) => void;
  onMatchFinished: (escaped: boolean, elapsedSeconds: number) => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const GameScreen: React.FC<GameScreenProps> = ({
  levelId,
  difficulty,
  settings,
  mpClient,
  spawnIndex,
  onExitToMenu,
  onAdvanceLevel,
  onMatchFinished,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const level = getLevelById(levelId);

  const [hud, setHud] = useState<HudSnapshot>({
    health: 100,
    stamina: 100,
    battery: 100,
    flashlightOn: true,
    crouching: false,
    sprinting: false,
    underwater: false,
    hiding: false,
    downed: false,
    dead: false,
    escaped: false,
    pointerLocked: false,
    interactionPrompt: null,
    inventory: [null, null, null, null, null, null],
    selectedSlot: 0,
    solvedPuzzles: [],
    objectives: level.objectivesUz.map((text) => ({ text, done: false })),
    dangerLevel: 0,
    subtitle: null,
    toast: null,
    elapsedSeconds: 0,
    escapeCountdown: level.escapeCountdownSeconds ?? null,
    fps: 60,
  });

  const [paused, setPaused] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [activePuzzle, setActivePuzzle] = useState<PuzzleDef | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [valveEntered, setValveEntered] = useState<number[]>([]);
  const [docModal, setDocModal] = useState<{ title: string; content: string } | null>(null);
  const [endState, setEndState] = useState<{ result: 'escaped' | 'dead'; elapsed: number } | null>(
    null
  );
  const [restartKey, setRestartKey] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const bridge = mpClient?.room ? mpClient.createNetworkBridge() : null;
    const engine = new GameEngine(
      canvas,
      level,
      settings,
      difficulty,
      {
        onHudUpdate: (snap) => setHud(snap),
        onOpenInventory: () => {
          setInventoryOpen((prev) => !prev);
        },
        onPauseToggle: () => {
          if (docModal) {
            setDocModal(null);
            return;
          }
          if (activePuzzle) {
            setActivePuzzle(null);
            return;
          }
          if (inventoryOpen) {
            setInventoryOpen(false);
            return;
          }
          setPaused((prev) => !prev);
        },
        onOpenPuzzleModal: (puzzle) => {
          setCodeInput('');
          setValveEntered([]);
          setActivePuzzle(puzzle);
        },
        onOpenDocumentModal: (title, content) => {
          setDocModal({ title, content });
        },
        onGameEnded: (result, elapsedSeconds) => {
          setEndState({ result, elapsed: elapsedSeconds });
          onMatchFinished(result === 'escaped', elapsedSeconds);
        },
      },
      bridge,
      spawnIndex
    );

    if (mpClient) {
      mpClient.setCallbacks({
        onToast: (msg) => engine.showToast(msg),
        onItemGranted: (item) => {
          engine.inventory.addItem({
            id: item.id,
            itemType: item.itemType,
            itemKey: item.itemKey,
            nameUz: item.nameUz,
            descriptionUz: item.descriptionUz,
            documentContentUz: item.documentContentUz,
          });
          engine.showToast(`${UZ.inventory.pickedUp} ${item.nameUz}`);
          if (item.itemType === 'document' && item.documentContentUz) {
            setDocModal({ title: item.nameUz, content: item.documentContentUz });
          }
        },
      });
    }

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [levelId, difficulty, restartKey]);

  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    const anyModal = Boolean(activePuzzle || docModal || endState);
    engineRef.current?.setPausedState(paused, inventoryOpen, anyModal);
  }, [paused, inventoryOpen, activePuzzle, docModal, endState]);

  const nextLevel = ALL_LEVELS.find((l) => l.order === level.order + 1) ?? null;

  const handleResume = () => {
    setPaused(false);
    setInventoryOpen(false);
    setActivePuzzle(null);
    setDocModal(null);
    engineRef.current?.requestPointerLock();
  };

  const handleSubmitCode = () => {
    if (!activePuzzle || !engineRef.current) return;
    const ok = engineRef.current.submitPasswordPuzzle(activePuzzle.id, codeInput);
    if (ok) {
      setActivePuzzle(null);
      engineRef.current.requestPointerLock();
    } else {
      setCodeInput('');
    }
  };

  const handleValveClick = (num: number) => {
    if (!activePuzzle || !engineRef.current) return;
    const res = engineRef.current.submitSequenceValue(activePuzzle.id, num);
    if (mpClient?.room) {
      setValveEntered((prev) => [...prev, num]);
    } else if (res.solved) {
      setActivePuzzle(null);
      engineRef.current.requestPointerLock();
    } else if (res.reset) {
      setValveEntered([]);
    } else {
      setValveEntered(res.entered);
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black select-none">
      {/* Fullscreen Three.js WebGL 2.0 Canvas */}
      <canvas
        ref={canvasRef}
        onClick={() => {
          if (!paused && !inventoryOpen && !activePuzzle && !docModal && !endState) {
            engineRef.current?.requestPointerLock();
          }
        }}
        className="block h-full w-full cursor-crosshair"
      />

      {/* Danger Vignette Pulse */}
      {hud.dangerLevel > 0.25 && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-200"
          style={{
            opacity: Math.min(0.85, hud.dangerLevel * 0.9),
            boxShadow: 'inset 0 0 120px rgba(158, 28, 28, 0.85)',
          }}
        />
      )}

      {/* Top Left: Level & Objectives */}
      <div className="pointer-events-none absolute left-5 top-5 max-w-sm space-y-2 rounded border border-[#c8a84b]/25 bg-[#090908]/75 p-3.5 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-4 border-b border-[#c8a84b]/20 pb-2">
          <div>
            <div className="font-mono text-[11px] tracking-widest text-[#c8a84b]">
              {level.subtitleUz}
            </div>
            <div className="text-sm font-bold tracking-wide text-[#e8e2d0]">{level.titleUz}</div>
          </div>
          <div className="text-right font-mono text-xs text-[#8c8675]">
            <div>{formatTime(hud.elapsedSeconds)}</div>
            <div className="text-[10px]">{hud.fps} FPS</div>
          </div>
        </div>

        {hud.escapeCountdown !== null && (
          <div className="rounded bg-[#9e1c1c]/35 px-2.5 py-1 font-mono text-xs font-semibold text-red-200">
            {UZ.hud.countdownTitle}: {formatTime(hud.escapeCountdown)}
          </div>
        )}

        <div className="space-y-1">
          <div className="font-mono text-[10px] tracking-widest text-[#8c8675]">
            {UZ.hud.objectives}
          </div>
          {hud.objectives.map((obj, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2 text-xs ${
                obj.done ? 'text-emerald-400/80 line-through' : 'text-[#e8e2d0]/90'
              }`}
            >
              <span className="mt-0.5 font-mono text-[11px]">{obj.done ? '[✓]' : '[ ]'}</span>
              <span>{obj.text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Top Center Warnings & Toasts */}
      <div className="pointer-events-none absolute left-1/2 top-6 flex -translate-x-1/2 flex-col items-center gap-2">
        {hud.hiding && (
          <div className="rounded border border-[#c8a84b]/40 bg-black/80 px-4 py-1.5 font-mono text-xs tracking-widest text-[#d7be69]">
            {UZ.hud.hidingWarning}
          </div>
        )}
        {hud.underwater && (
          <div className="rounded border border-cyan-400/40 bg-cyan-950/80 px-4 py-1.5 font-mono text-xs tracking-widest text-cyan-200">
            {UZ.hud.underwater}
          </div>
        )}
        {hud.downed && (
          <div className="rounded border border-red-500/60 bg-red-950/85 px-4 py-2 font-mono text-xs font-bold tracking-wider text-red-200">
            {UZ.hud.downed}
          </div>
        )}
        {hud.toast && (
          <div className="rounded border border-[#c8a84b]/45 bg-[#12120f]/95 px-4 py-2 text-xs font-medium text-[#e8e2d0] shadow-lg">
            {hud.toast}
          </div>
        )}
      </div>

      {/* Center Crosshair + Interaction Prompt */}
      {!paused && !inventoryOpen && !activePuzzle && !docModal && !endState && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div className="h-1.5 w-1.5 rounded-full bg-[#e8e2d0]/80 shadow-[0_0_6px_rgba(255,255,255,0.6)]" />
          {hud.interactionPrompt && (
            <div className="mt-6 rounded border border-[#c8a84b]/50 bg-[#090908]/85 px-3.5 py-1.5 font-mono text-xs font-semibold tracking-wide text-[#d7be69]">
              {hud.interactionPrompt}
            </div>
          )}
          {!hud.pointerLocked && (
            <div className="mt-10 rounded border border-white/20 bg-black/80 px-5 py-2.5 font-mono text-xs tracking-widest text-[#e8e2d0]">
              {UZ.hud.clickToLock}
            </div>
          )}
        </div>
      )}

      {/* Subtitles */}
      {hud.subtitle && (
        <div className="pointer-events-none absolute bottom-28 left-1/2 -translate-x-1/2 rounded bg-black/75 px-4 py-1.5 font-mono text-xs text-[#e8e2d0]/90">
          {hud.subtitle}
        </div>
      )}

      {/* Bottom HUD Row: Vitals + 6-Slot Inventory Strip (overlap-free responsive layout) */}
      <div className="pointer-events-none absolute inset-x-5 bottom-4 flex flex-wrap items-end justify-between gap-4">
        <div className="w-56 space-y-2 rounded border border-[#c8a84b]/25 bg-[#090908]/80 p-3 backdrop-blur-sm">
          <div>
            <div className="mb-1 flex justify-between font-mono text-[10px] text-[#8c8675]">
              <span>{UZ.hud.health}</span>
              <span className="text-[#e8e2d0]">{hud.health}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-sm bg-white/10">
              <div
                className="h-full bg-gradient-to-r from-[#8c3b2b] to-[#c93b2b] transition-all duration-150"
                style={{ width: `${hud.health}%` }}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between font-mono text-[10px] text-[#8c8675]">
              <span>{UZ.hud.stamina}</span>
              <span className="text-[#e8e2d0]">{hud.stamina}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
              <div
                className="h-full bg-[#c8a84b] transition-all duration-100"
                style={{ width: `${hud.stamina}%` }}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between font-mono text-[10px] text-[#8c8675]">
              <span>
                {UZ.hud.battery} ({hud.flashlightOn ? 'YONIQ' : 'O\'CHIQ'})
              </span>
              <span className="text-[#e8e2d0]">{hud.battery}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
              <div
                className="h-full bg-cyan-400 transition-all duration-150"
                style={{ width: `${hud.battery}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center gap-1.5 sm:items-end lg:items-center">
          <div className="flex gap-1.5 rounded border border-[#c8a84b]/25 bg-[#090908]/85 p-1.5">
            {hud.inventory.map((slot, idx) => (
              <div
                key={idx}
                className={`flex h-11 w-16 flex-col items-center justify-center rounded border px-1 text-center sm:w-20 ${
                  idx === hud.selectedSlot
                    ? 'border-[#c8a84b] bg-[#c8a84b]/15'
                    : 'border-white/10 bg-black/40'
                }`}
              >
                {slot ? (
                  <>
                    <span className="line-clamp-1 text-[10px] font-semibold text-[#e8e2d0]">
                      {slot.nameUz}
                    </span>
                    {slot.quantity > 1 && (
                      <span className="font-mono text-[9px] text-[#c8a84b]">x{slot.quantity}</span>
                    )}
                  </>
                ) : (
                  <span className="font-mono text-[9px] text-[#8c8675]/60">{idx + 1}</span>
                )}
              </div>
            ))}
          </div>
          <div className="text-center font-mono text-[10px] tracking-wide text-[#8c8675]/80">
            {UZ.hud.tutorialKeys}
          </div>
        </div>
      </div>

      {/* TAB Inventory Modal */}
      {inventoryOpen && !endState && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-lg border border-[#c8a84b]/40 bg-[#12120f] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-mono text-lg font-bold tracking-wider text-[#d7be69]">
                {UZ.inventory.title}
              </h2>
              <button
                onClick={handleResume}
                className="rounded border border-white/20 px-3 py-1 font-mono text-xs text-[#e8e2d0] hover:bg-white/10"
              >
                {UZ.inventory.close}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {hud.inventory.map((slot, idx) => (
                <div
                  key={idx}
                  className="flex min-h-[120px] flex-col justify-between rounded border border-white/10 bg-[#090908] p-3"
                >
                  {slot ? (
                    <>
                      <div>
                        <div className="text-sm font-semibold text-[#e8e2d0]">
                          {slot.nameUz} {slot.quantity > 1 ? `(x${slot.quantity})` : ''}
                        </div>
                        <p className="mt-1 text-xs text-[#8c8675]">{slot.descriptionUz}</p>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <button
                          onClick={() => engineRef.current?.useInventorySlot(idx)}
                          className="flex-1 rounded bg-[#c8a84b] px-2 py-1 font-mono text-[11px] font-bold text-black hover:bg-[#d7be69]"
                        >
                          {slot.itemType === 'document' ? UZ.inventory.read : UZ.inventory.use}
                        </button>
                        <button
                          onClick={() => engineRef.current?.inventory.dropAtSlot(idx)}
                          className="rounded border border-red-500/40 px-2 py-1 font-mono text-[11px] text-red-300 hover:bg-red-950/50"
                        >
                          {UZ.inventory.drop}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex h-full items-center justify-center font-mono text-xs text-[#8c8675]/50">
                      {UZ.inventory.emptySlot}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Document Reader Modal */}
      {docModal && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-lg border border-[#c8a84b]/50 bg-[#161510] p-6 shadow-2xl">
            <div className="mb-2 font-mono text-xs tracking-widest text-[#c8a84b]">ARXIV HUJJATI</div>
            <h3 className="mb-4 text-xl font-bold text-[#e8e2d0]">{docModal.title}</h3>
            <p className="whitespace-pre-line rounded border border-white/10 bg-black/50 p-4 text-sm leading-relaxed text-[#e8e2d0]/90">
              {docModal.content}
            </p>
            <button
              onClick={() => {
                setDocModal(null);
                engineRef.current?.requestPointerLock();
              }}
              className="mt-5 w-full rounded bg-[#c8a84b] py-2.5 font-mono text-xs font-bold tracking-wider text-black hover:bg-[#d7be69]"
            >
              YOPISH VA DAVOM ETISH
            </button>
          </div>
        </div>
      )}

      {/* Password / Sequence Puzzle Modal */}
      {activePuzzle && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-lg border border-[#c8a84b]/50 bg-[#12120f] p-6 shadow-2xl">
            <h3 className="font-mono text-base font-bold tracking-wider text-[#d7be69]">
              {activePuzzle.titleUz}
            </h3>
            <p className="mt-1 text-xs text-[#8c8675]">{activePuzzle.descriptionUz}</p>

            {activePuzzle.type === 'password_lock' && (
              <div className="mt-5">
                <div className="mb-3 rounded border border-emerald-500/30 bg-black px-4 py-3 text-center font-mono text-2xl tracking-[0.45em] text-emerald-400">
                  {codeInput || '----'}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '←'].map((key) => (
                    <button
                      key={key}
                      onClick={() => {
                        if (key === 'C') setCodeInput('');
                        else if (key === '←') setCodeInput((p) => p.slice(0, -1));
                        else if (codeInput.length < 6) setCodeInput((p) => p + key);
                      }}
                      className="rounded border border-white/15 bg-white/5 py-3 font-mono text-base font-bold text-[#e8e2d0] hover:bg-[#c8a84b]/20"
                    >
                      {key}
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex gap-3">
                  <button
                    onClick={() => {
                      setActivePuzzle(null);
                      engineRef.current?.requestPointerLock();
                    }}
                    className="flex-1 rounded border border-white/20 py-2.5 font-mono text-xs text-[#e8e2d0] hover:bg-white/10"
                  >
                    {UZ.puzzle.cancel}
                  </button>
                  <button
                    onClick={handleSubmitCode}
                    className="flex-1 rounded bg-[#c8a84b] py-2.5 font-mono text-xs font-bold text-black hover:bg-[#d7be69]"
                  >
                    {UZ.puzzle.submit}
                  </button>
                </div>
              </div>
            )}

            {activePuzzle.type === 'sequence_valves' && (
              <div className="mt-5">
                <div className="mb-3 rounded border border-white/10 bg-black p-3 text-center font-mono text-sm text-[#d7be69]">
                  Kiritilgan tartib: {valveEntered.length > 0 ? valveEntered.join(' → ') : '—'}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[1, 2, 3, 4].map((num) => (
                    <button
                      key={num}
                      onClick={() => handleValveClick(num)}
                      className="rounded border border-[#c8a84b]/40 bg-[#1a1914] py-4 font-mono text-base font-bold text-[#e8e2d0] hover:bg-[#c8a84b]/25"
                    >
                      KLAPAN #{num}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => {
                    setActivePuzzle(null);
                    engineRef.current?.requestPointerLock();
                  }}
                  className="mt-4 w-full rounded border border-white/20 py-2 font-mono text-xs text-[#e8e2d0] hover:bg-white/10"
                >
                  {UZ.puzzle.cancel}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pause Menu (ESC) */}
      {paused && !endState && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-sm space-y-3 rounded-lg border border-[#c8a84b]/40 bg-[#12120f] p-7 text-center shadow-2xl">
            <h2 className="mb-4 font-mono text-xl font-bold tracking-widest text-[#d7be69]">
              {UZ.overlay.paused}
            </h2>
            <button
              onClick={handleResume}
              className="w-full rounded bg-[#c8a84b] py-3 font-mono text-xs font-bold tracking-wider text-black hover:bg-[#d7be69]"
            >
              {UZ.overlay.resume}
            </button>
            {!mpClient && (
              <button
                onClick={() => {
                  setPaused(false);
                  setRestartKey((k) => k + 1);
                }}
                className="w-full rounded border border-white/20 py-3 font-mono text-xs tracking-wider text-[#e8e2d0] hover:bg-white/10"
              >
                {UZ.overlay.restart}
              </button>
            )}
            <button
              onClick={onExitToMenu}
              className="w-full rounded border border-red-500/40 py-3 font-mono text-xs tracking-wider text-red-300 hover:bg-red-950/40"
            >
              {UZ.overlay.quitToMenu}
            </button>
          </div>
        </div>
      )}

      {/* Death / Victory Screen */}
      {endState && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/90 p-6 backdrop-blur-md">
          <div className="w-full max-w-md rounded-lg border border-[#c8a84b]/40 bg-[#12120f] p-8 text-center shadow-2xl">
            <h2
              className={`font-mono text-2xl font-bold tracking-wider ${
                endState.result === 'escaped' ? 'text-emerald-400' : 'text-red-500'
              }`}
            >
              {endState.result === 'escaped' ? UZ.overlay.escapedTitle : UZ.overlay.deadTitle}
            </h2>
            <p className="mt-2 text-sm text-[#8c8675]">
              {endState.result === 'escaped'
                ? UZ.overlay.escapedSubtitle
                : UZ.overlay.deadSubtitle}
            </p>
            <div className="my-5 rounded border border-white/10 bg-black/50 py-3 font-mono text-sm text-[#d7be69]">
              {UZ.overlay.timeTaken}: {formatTime(endState.elapsed)}
            </div>
            <div className="space-y-3">
              {endState.result === 'escaped' && nextLevel && !mpClient && (
                <button
                  onClick={() => {
                    setEndState(null);
                    onAdvanceLevel(nextLevel.id);
                  }}
                  className="w-full rounded bg-emerald-500 py-3 font-mono text-xs font-bold tracking-wider text-black hover:bg-emerald-400"
                >
                  {UZ.overlay.nextLevel}: {nextLevel.titleUz}
                </button>
              )}
              {!mpClient && (
                <button
                  onClick={() => {
                    setEndState(null);
                    setRestartKey((k) => k + 1);
                  }}
                  className="w-full rounded bg-[#c8a84b] py-3 font-mono text-xs font-bold tracking-wider text-black hover:bg-[#d7be69]"
                >
                  {UZ.overlay.restart}
                </button>
              )}
              <button
                onClick={onExitToMenu}
                className="w-full rounded border border-white/20 py-3 font-mono text-xs tracking-wider text-[#e8e2d0] hover:bg-white/10"
              >
                {UZ.overlay.quitToMenu}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
