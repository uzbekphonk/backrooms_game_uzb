import React, { useEffect, useState } from 'react';
import {
  ALL_LEVELS,
  DEFAULT_SETTINGS,
  type Difficulty,
  type GameSettings,
  type GraphicsPreset,
  type LevelId,
  type UserProfile,
} from '@backrooms/shared';
import type {
  LobbySnapshot,
  MultiplayerClient,
  PublicRoomListing,
} from '../multiplayer/MultiplayerClient.js';
import { UZ } from '../localization/uz.js';

export const SingleplayerPage: React.FC<{
  selectedLevel: LevelId;
  difficulty: Difficulty;
  onChangeLevel: (id: LevelId) => void;
  onChangeDifficulty: (d: Difficulty) => void;
  onStart: () => void;
  onBack: () => void;
}> = ({ selectedLevel, difficulty, onChangeLevel, onChangeDifficulty, onStart, onBack }) => {
  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <div className="font-mono text-xs tracking-widest text-[#c8a84b]">YAKKA REJIM</div>
          <h1 className="text-3xl font-bold tracking-tight text-[#e8e2d0]">{UZ.menu.singleplayer}</h1>
        </div>
        <button
          onClick={onBack}
          className="rounded border border-white/20 px-4 py-2 font-mono text-xs hover:bg-white/10"
        >
          {UZ.nav.back}
        </button>
      </div>

      <h2 className="mb-3 font-mono text-xs tracking-widest text-[#8c8675]">
        {UZ.menu.selectLevel}
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {ALL_LEVELS.map((lvl) => {
          const active = lvl.id === selectedLevel;
          return (
            <button
              key={lvl.id}
              onClick={() => onChangeLevel(lvl.id)}
              className={`rounded-lg border p-5 text-left transition ${
                active
                  ? 'border-[#c8a84b] bg-[#1a1811] amber-glow'
                  : 'border-white/10 bg-[#12120f]/90 hover:border-white/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[#c8a84b]">{lvl.subtitleUz}</span>
                <span className="rounded bg-black/50 px-2 py-0.5 font-mono text-[10px] text-[#8c8675]">
                  0{lvl.order}
                </span>
              </div>
              <div className="mt-1 text-xl font-bold text-[#e8e2d0]">{lvl.titleUz}</div>
              <p className="mt-2 text-xs leading-relaxed text-[#8c8675]">{lvl.descriptionUz}</p>
              <div className="mt-3 font-mono text-[11px] text-[#d7be69]">
                Tahdid: {lvl.monster.nameUz}
              </div>
            </button>
          );
        })}
      </div>

      <h2 className="mb-3 mt-8 font-mono text-xs tracking-widest text-[#8c8675]">
        {UZ.menu.selectDifficulty}
      </h2>
      <div className="grid gap-3 md:grid-cols-3">
        {(['normal', 'hard', 'nightmare'] as Difficulty[]).map((d) => {
          const active = d === difficulty;
          return (
            <button
              key={d}
              onClick={() => onChangeDifficulty(d)}
              className={`rounded-lg border p-4 text-left transition ${
                active
                  ? 'border-[#c8a84b] bg-[#1a1811]'
                  : 'border-white/10 bg-[#12120f]/90 hover:border-white/30'
              }`}
            >
              <div className="font-mono text-sm font-bold text-[#e8e2d0]">{UZ.difficulty[d]}</div>
              <p className="mt-1 text-xs text-[#8c8675]">
                {d === 'normal'
                  ? UZ.difficulty.normalDesc
                  : d === 'hard'
                    ? UZ.difficulty.hardDesc
                    : UZ.difficulty.nightmareDesc}
              </p>
            </button>
          );
        })}
      </div>

      <div className="mt-8 flex justify-end">
        <button
          onClick={onStart}
          className="rounded-md bg-[#c8a84b] px-8 py-3.5 font-mono text-sm font-bold tracking-widest text-black transition hover:bg-[#d7be69]"
        >
          {UZ.menu.startMission}
        </button>
      </div>
    </div>
  );
};

export const MultiplayerPage: React.FC<{
  playerName: string;
  mpClient: MultiplayerClient;
  onEnteredLobby: () => void;
  onBack: () => void;
}> = ({ playerName, mpClient, onEnteredLobby, onBack }) => {
  const [nameInput, setNameInput] = useState(playerName);
  const [joinCode, setJoinCode] = useState('');
  const [levelId, setLevelId] = useState<LevelId>('level01_yellow_maze');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [publicRooms, setPublicRooms] = useState<PublicRoomListing[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshRooms = async () => {
    try {
      const list = await mpClient.listPublicRooms();
      setPublicRooms(list);
    } catch {
      setPublicRooms([]);
    }
  };

  useEffect(() => {
    void refreshRooms();
  }, []);

  const cleanName = nameInput.trim() || 'Sayohatchi';

  const handleCreate = async (isPrivate: boolean) => {
    setLoading(true);
    setError(null);
    try {
      await mpClient.createRoom({
        playerName: cleanName,
        levelId,
        difficulty,
        isPrivate,
      });
      onEnteredLobby();
    } catch (err) {
      setError((err as Error).message || UZ.lobby.connectionError);
    } finally {
      setLoading(false);
    }
  };

  const handleJoinCode = async () => {
    if (!joinCode.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await mpClient.joinByCode(joinCode.trim(), cleanName);
      onEnteredLobby();
    } catch (err) {
      setError((err as Error).message || UZ.lobby.connectionError);
    } finally {
      setLoading(false);
    }
  };

  const handlePublicMatch = async () => {
    setLoading(true);
    setError(null);
    try {
      await mpClient.joinPublicOrCreate({
        playerName: cleanName,
        levelId,
        difficulty,
      });
      onEnteredLobby();
    } catch (err) {
      setError((err as Error).message || UZ.lobby.connectionError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <div className="font-mono text-xs tracking-widest text-[#c8a84b]">1–4 O'YINCHI</div>
          <h1 className="text-3xl font-bold text-[#e8e2d0]">{UZ.menu.multiplayer}</h1>
        </div>
        <button
          onClick={onBack}
          className="rounded border border-white/20 px-4 py-2 font-mono text-xs hover:bg-white/10"
        >
          {UZ.nav.back}
        </button>
      </div>

      {error && (
        <div className="mb-6 rounded border border-red-500/50 bg-red-950/50 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="mb-6 rounded-lg border border-white/10 bg-[#12120f] p-5">
        <label className="block font-mono text-xs text-[#8c8675]">{UZ.auth.displayName}</label>
        <input
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          maxLength={18}
          className="mt-2 w-full max-w-sm rounded border border-white/15 bg-black px-3.5 py-2 text-sm text-[#e8e2d0] focus:border-[#c8a84b] focus:outline-none"
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Create Room */}
        <div className="space-y-4 rounded-lg border border-white/10 bg-[#12120f] p-6">
          <h2 className="font-mono text-lg font-bold text-[#d7be69]">{UZ.menu.createRoom}</h2>
          <div>
            <label className="block font-mono text-xs text-[#8c8675]">{UZ.menu.selectLevel}</label>
            <select
              value={levelId}
              onChange={(e) => setLevelId(e.target.value as LevelId)}
              className="mt-1.5 w-full rounded border border-white/15 bg-black px-3 py-2 text-sm text-[#e8e2d0]"
            >
              {ALL_LEVELS.map((l) => (
                <option key={l.id} value={l.id}>
                  0{l.order} — {l.titleUz}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-mono text-xs text-[#8c8675]">
              {UZ.menu.selectDifficulty}
            </label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              className="mt-1.5 w-full rounded border border-white/15 bg-black px-3 py-2 text-sm text-[#e8e2d0]"
            >
              <option value="normal">{UZ.difficulty.normal}</option>
              <option value="hard">{UZ.difficulty.hard}</option>
              <option value="nightmare">{UZ.difficulty.nightmare}</option>
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            <button
              disabled={loading}
              onClick={() => handleCreate(true)}
              className="flex-1 rounded bg-[#c8a84b] py-2.5 font-mono text-xs font-bold text-black hover:bg-[#d7be69] disabled:opacity-50"
            >
              {UZ.lobby.privateRoom}
            </button>
            <button
              disabled={loading}
              onClick={() => handleCreate(false)}
              className="flex-1 rounded border border-[#c8a84b]/50 py-2.5 font-mono text-xs font-bold text-[#d7be69] hover:bg-[#c8a84b]/10 disabled:opacity-50"
            >
              {UZ.lobby.publicRoom}
            </button>
          </div>
        </div>

        {/* Join by Code & Public Matchmaking */}
        <div className="space-y-4 rounded-lg border border-white/10 bg-[#12120f] p-6">
          <h2 className="font-mono text-lg font-bold text-[#d7be69]">{UZ.menu.joinRoom}</h2>
          <div className="flex gap-2">
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder={UZ.lobby.enterCode}
              maxLength={6}
              className="flex-1 rounded border border-white/15 bg-black px-3.5 py-2 font-mono text-sm uppercase tracking-widest text-[#e8e2d0] focus:border-[#c8a84b] focus:outline-none"
            />
            <button
              disabled={loading || joinCode.trim().length < 4}
              onClick={handleJoinCode}
              className="rounded bg-[#c8a84b] px-5 py-2 font-mono text-xs font-bold text-black hover:bg-[#d7be69] disabled:opacity-50"
            >
              KIRISH
            </button>
          </div>

          <div className="border-t border-white/10 pt-4">
            <button
              disabled={loading}
              onClick={handlePublicMatch}
              className="w-full rounded border border-emerald-500/40 bg-emerald-950/30 py-3 font-mono text-xs font-bold tracking-wider text-emerald-300 hover:bg-emerald-900/40"
            >
              {UZ.menu.publicMatch}
            </button>
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between font-mono text-[11px] text-[#8c8675]">
              <span>OCHIQ XONALAR</span>
              <button onClick={refreshRooms} className="text-[#c8a84b] hover:underline">
                YANGILASH
              </button>
            </div>
            {publicRooms.length === 0 ? (
              <div className="rounded border border-white/5 bg-black/40 p-3 text-xs text-[#8c8675]">
                Hozircha ochiq xonalar yo'q. Yangi xona yarating!
              </div>
            ) : (
              publicRooms.map((r) => (
                <div
                  key={r.roomId}
                  className="flex items-center justify-between rounded border border-white/10 bg-black/50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-[#d7be69]">{r.roomCode}</span>
                    <span className="ml-2 text-[#8c8675]">
                      ({r.clients}/{r.maxClients})
                    </span>
                  </div>
                  <button
                    onClick={async () => {
                      setLoading(true);
                      await mpClient.joinRoomById(r.roomId, cleanName);
                      onEnteredLobby();
                    }}
                    className="rounded bg-[#c8a84b]/20 px-3 py-1 font-mono text-[11px] text-[#d7be69] hover:bg-[#c8a84b]/35"
                  >
                    QO'SHILISH
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const LobbyPage: React.FC<{
  lobby: LobbySnapshot | null;
  mpClient: MultiplayerClient;
  onLeave: () => void;
}> = ({ lobby, mpClient, onLeave }) => {
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);

  if (!lobby) {
    return (
      <div className="flex h-screen items-center justify-center font-mono text-sm text-[#c8a84b]">
        {UZ.lobby.connecting}
      </div>
    );
  }

  const localId = mpClient.room?.sessionId;
  const me = lobby.players.find((p) => p.id === localId);
  const allReady = lobby.players.every((p) => p.ready || p.isHost);

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="font-mono text-xs tracking-widest text-[#c8a84b]">
            {lobby.isPrivate ? UZ.lobby.privateRoom : UZ.lobby.publicRoom}
          </div>
          <h1 className="text-3xl font-bold text-[#e8e2d0]">{UZ.lobby.title}</h1>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded border border-[#c8a84b]/40 bg-[#12120f] px-4 py-2 font-mono text-sm">
            <span className="text-[#8c8675]">{UZ.lobby.roomCode}: </span>
            <span className="font-bold tracking-widest text-[#d7be69]">{lobby.roomCode}</span>
          </div>
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(lobby.roomCode);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="rounded border border-white/20 px-3 py-2 font-mono text-xs hover:bg-white/10"
          >
            {copied ? UZ.lobby.copied : UZ.lobby.copyCode}
          </button>
          <button
            onClick={onLeave}
            className="rounded border border-red-500/40 px-4 py-2 font-mono text-xs text-red-300 hover:bg-red-950/40"
          >
            {UZ.lobby.leaveRoom}
          </button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Players List */}
        <div className="space-y-3 rounded-lg border border-white/10 bg-[#12120f] p-5 md:col-span-2">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h2 className="font-mono text-sm font-bold text-[#d7be69]">
              {UZ.lobby.players} ({lobby.players.length}/4)
            </h2>
            <span className="font-mono text-xs text-[#8c8675]">{UZ.lobby.waitingPlayers}</span>
          </div>

          <div className="space-y-2.5">
            {lobby.players.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded border border-white/10 bg-black/50 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <div className="h-2.5 w-2.5 rounded-full bg-[#c8a84b]" />
                  <span className="font-semibold text-[#e8e2d0]">{p.name}</span>
                  {p.isHost && (
                    <span className="rounded bg-[#c8a84b]/20 px-2 py-0.5 font-mono text-[10px] text-[#d7be69]">
                      {UZ.lobby.hostBadge}
                    </span>
                  )}
                </div>
                <span
                  className={`font-mono text-xs font-bold ${
                    p.ready || p.isHost ? 'text-emerald-400' : 'text-[#8c8675]'
                  }`}
                >
                  {p.ready || p.isHost ? UZ.lobby.ready : UZ.lobby.notReady}
                </span>
              </div>
            ))}
          </div>

          {/* Host Configuration */}
          {me?.isHost && (
            <div className="mt-4 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
              <div>
                <label className="block font-mono text-[11px] text-[#8c8675]">
                  {UZ.menu.selectLevel}
                </label>
                <select
                  value={lobby.levelId}
                  onChange={(e) =>
                    mpClient.updateLobbyConfig(e.target.value as LevelId, lobby.difficulty)
                  }
                  className="mt-1 w-full rounded border border-white/15 bg-black px-3 py-2 text-xs text-[#e8e2d0]"
                >
                  {ALL_LEVELS.map((l) => (
                    <option key={l.id} value={l.id}>
                      0{l.order} — {l.titleUz}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-mono text-[11px] text-[#8c8675]">
                  {UZ.menu.selectDifficulty}
                </label>
                <select
                  value={lobby.difficulty}
                  onChange={(e) =>
                    mpClient.updateLobbyConfig(lobby.levelId, e.target.value as Difficulty)
                  }
                  className="mt-1 w-full rounded border border-white/15 bg-black px-3 py-2 text-xs text-[#e8e2d0]"
                >
                  <option value="normal">{UZ.difficulty.normal}</option>
                  <option value="hard">{UZ.difficulty.hard}</option>
                  <option value="nightmare">{UZ.difficulty.nightmare}</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex gap-3 pt-4">
            {!me?.isHost && (
              <button
                onClick={() => mpClient.toggleReady()}
                className="flex-1 rounded border border-[#c8a84b]/60 py-3 font-mono text-xs font-bold text-[#d7be69] hover:bg-[#c8a84b]/15"
              >
                {UZ.lobby.toggleReady}
              </button>
            )}
            {me?.isHost && (
              <button
                disabled={!allReady}
                onClick={() => mpClient.startGame()}
                className="flex-1 rounded bg-[#c8a84b] py-3 font-mono text-xs font-bold tracking-wider text-black hover:bg-[#d7be69] disabled:opacity-45"
              >
                {allReady ? UZ.lobby.startGame : UZ.lobby.needAllReady}
              </button>
            )}
          </div>
        </div>

        {/* Lobby Chat */}
        <div className="flex h-96 flex-col rounded-lg border border-white/10 bg-[#12120f] p-4">
          <div className="mb-2 border-b border-white/10 pb-2 font-mono text-xs text-[#d7be69]">
            XONA SUHBATI
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
            {lobby.chat.map((c, idx) => (
              <div key={idx} className="rounded bg-black/40 p-2">
                <span className="font-semibold text-[#c8a84b]">{c.sender}: </span>
                <span className="text-[#e8e2d0]">{c.text}</span>
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatText.trim()) return;
              mpClient.sendChat(chatText);
              setChatText('');
            }}
            className="mt-3 flex gap-2"
          >
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder={UZ.lobby.chatPlaceholder}
              className="flex-1 rounded border border-white/15 bg-black px-3 py-1.5 text-xs text-[#e8e2d0] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded bg-[#c8a84b] px-3 py-1.5 font-mono text-[11px] font-bold text-black"
            >
              {UZ.lobby.send}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export const ProfilePage: React.FC<{
  user: UserProfile | null;
  guestName: string;
  onBack: () => void;
}> = ({ user, guestName, onBack }) => {
  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-bold text-[#e8e2d0]">{UZ.profile.title}</h1>
        <button
          onClick={onBack}
          className="rounded border border-white/20 px-4 py-2 font-mono text-xs hover:bg-white/10"
        >
          {UZ.nav.back}
        </button>
      </div>

      <div className="rounded-lg border border-[#c8a84b]/30 bg-[#12120f] p-6">
        <div className="mb-6 border-b border-white/10 pb-4">
          <div className="font-mono text-xs text-[#c8a84b]">O'YINCHI</div>
          <div className="text-2xl font-bold text-[#e8e2d0]">
            {user ? user.displayName : guestName}
          </div>
          {user && <div className="font-mono text-xs text-[#8c8675]">@{user.username}</div>}
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="rounded border border-white/10 bg-black/50 p-4">
            <div className="font-mono text-[11px] text-[#8c8675]">{UZ.profile.gamesPlayed}</div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#e8e2d0]">
              {user?.gamesPlayed ?? 0}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-black/50 p-4">
            <div className="font-mono text-[11px] text-[#8c8675]">{UZ.profile.escapes}</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">
              {user?.escapesCount ?? 0}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-black/50 p-4">
            <div className="font-mono text-[11px] text-[#8c8675]">{UZ.profile.deaths}</div>
            <div className="mt-1 font-mono text-2xl font-bold text-red-400">
              {user?.deathsCount ?? 0}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-black/50 p-4">
            <div className="font-mono text-[11px] text-[#8c8675]">{UZ.profile.revives}</div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#d7be69]">
              {user?.revivesCount ?? 0}
            </div>
          </div>
          <div className="col-span-2 rounded border border-white/10 bg-black/50 p-4 sm:col-span-2">
            <div className="font-mono text-[11px] text-[#8c8675]">{UZ.profile.bestTime}</div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#d7be69]">
              {user?.bestTimeSeconds != null ? `${user.bestTimeSeconds} soniya` : UZ.profile.noRecord}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SettingsPage: React.FC<{
  settings: GameSettings;
  onSave: (s: GameSettings) => void;
  onBack: () => void;
}> = ({ settings, onSave, onBack }) => {
  const [draft, setDraft] = useState<GameSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-bold text-[#e8e2d0]">{UZ.settings.title}</h1>
        <button
          onClick={onBack}
          className="rounded border border-white/20 px-4 py-2 font-mono text-xs hover:bg-white/10"
        >
          {UZ.nav.back}
        </button>
      </div>

      <div className="space-y-6 rounded-lg border border-white/10 bg-[#12120f] p-6">
        <div>
          <h2 className="mb-3 font-mono text-xs tracking-widest text-[#c8a84b]">
            {UZ.settings.graphics}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-[#8c8675]">{UZ.settings.preset}</label>
              <select
                value={draft.graphicsPreset}
                onChange={(e) =>
                  setDraft({ ...draft, graphicsPreset: e.target.value as GraphicsPreset })
                }
                className="mt-1.5 w-full rounded border border-white/15 bg-black px-3 py-2 text-sm text-[#e8e2d0]"
              >
                <option value="low">{UZ.settings.presets.low}</option>
                <option value="medium">{UZ.settings.presets.medium}</option>
                <option value="high">{UZ.settings.presets.high}</option>
                <option value="ultra">{UZ.settings.presets.ultra}</option>
              </select>
            </div>
            <div className="space-y-2 pt-2 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.shadowsEnabled}
                  onChange={(e) => setDraft({ ...draft, shadowsEnabled: e.target.checked })}
                />
                <span>{UZ.settings.shadows}</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.postProcessingEnabled}
                  onChange={(e) => setDraft({ ...draft, postProcessingEnabled: e.target.checked })}
                />
                <span>{UZ.settings.postProcessing}</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.particlesEnabled}
                  onChange={(e) => setDraft({ ...draft, particlesEnabled: e.target.checked })}
                />
                <span>{UZ.settings.particles}</span>
              </label>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 pt-5">
          <h2 className="mb-3 font-mono text-xs tracking-widest text-[#c8a84b]">
            {UZ.settings.controls}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex justify-between text-xs text-[#8c8675]">
                <span>{UZ.settings.fov}</span>
                <span>{draft.fov}°</span>
              </div>
              <input
                type="range"
                min={60}
                max={100}
                value={draft.fov}
                onChange={(e) => setDraft({ ...draft, fov: Number(e.target.value) })}
                className="mt-1 w-full accent-[#c8a84b]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-[#8c8675]">
                <span>{UZ.settings.sensitivity}</span>
                <span>{draft.mouseSensitivity.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.5}
                step={0.1}
                value={draft.mouseSensitivity}
                onChange={(e) => setDraft({ ...draft, mouseSensitivity: Number(e.target.value) })}
                className="mt-1 w-full accent-[#c8a84b]"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 pt-5">
          <h2 className="mb-3 font-mono text-xs tracking-widest text-[#c8a84b]">
            {UZ.settings.audio}
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <div className="flex justify-between text-xs text-[#8c8675]">
                <span>{UZ.settings.masterVolume}</span>
                <span>{Math.round(draft.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={draft.masterVolume}
                onChange={(e) => setDraft({ ...draft, masterVolume: Number(e.target.value) })}
                className="mt-1 w-full accent-[#c8a84b]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-[#8c8675]">
                <span>{UZ.settings.sfxVolume}</span>
                <span>{Math.round(draft.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={draft.sfxVolume}
                onChange={(e) => setDraft({ ...draft, sfxVolume: Number(e.target.value) })}
                className="mt-1 w-full accent-[#c8a84b]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-[#8c8675]">
                <span>{UZ.settings.ambientVolume}</span>
                <span>{Math.round(draft.ambientVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={draft.ambientVolume}
                onChange={(e) => setDraft({ ...draft, ambientVolume: Number(e.target.value) })}
                className="mt-1 w-full accent-[#c8a84b]"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-5">
          <button
            onClick={() => setDraft({ ...DEFAULT_SETTINGS })}
            className="rounded border border-white/20 px-4 py-2 font-mono text-xs hover:bg-white/10"
          >
            {UZ.settings.reset}
          </button>
          <div className="flex items-center gap-3">
            {savedNotice && <span className="text-xs text-emerald-400">{UZ.settings.savedMsg}</span>}
            <button
              onClick={() => {
                onSave(draft);
                setSavedNotice(true);
                setTimeout(() => setSavedNotice(false), 2000);
              }}
              className="rounded bg-[#c8a84b] px-6 py-2.5 font-mono text-xs font-bold text-black hover:bg-[#d7be69]"
            >
              {UZ.settings.save}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
