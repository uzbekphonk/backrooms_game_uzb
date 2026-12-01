import React, { useEffect, useMemo, useState } from 'react';
import {
  ALL_LEVELS,
  type Difficulty,
  type GameSettings,
  type LevelId,
  type UserProfile,
} from '@backrooms/shared';
import { UZ } from './localization/uz.js';
import {
  apiGetMe,
  apiLogin,
  apiRecordMatch,
  apiRegister,
  getSavedToken,
  loadSettings,
  saveSettings,
  saveToken,
} from './services/api.js';
import { MultiplayerClient, type LobbySnapshot } from './multiplayer/MultiplayerClient.js';
import { GameScreen } from './ui/GameScreen.js';
import {
  LobbyPage,
  MultiplayerPage,
  ProfilePage,
  SettingsPage,
  SingleplayerPage,
} from './ui/LobbyPages.js';

type PageRoute =
  | 'landing'
  | 'login'
  | 'register'
  | 'menu'
  | 'singleplayer'
  | 'multiplayer'
  | 'lobby'
  | 'game'
  | 'profile'
  | 'settings';

export function App() {
  const [page, setPage] = useState<PageRoute>('landing');
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [token, setToken] = useState<string | null>(() => getSavedToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [guestName] = useState('Sayohatchi');

  const [selectedLevel, setSelectedLevel] = useState<LevelId>('level01_yellow_maze');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');

  // Auth forms
  const [authUser, setAuthUser] = useState('');
  const [authDisplay, setAuthDisplay] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authConfirm, setAuthConfirm] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Multiplayer state
  const mpClient = useMemo(() => new MultiplayerClient(), []);
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const [isMultiplayerMatch, setIsMultiplayerMatch] = useState(false);

  useEffect(() => {
    if (token) {
      void apiGetMe(token).then((u) => {
        if (u) setUser(u);
        else {
          saveToken(null);
          setToken(null);
        }
      });
    }
  }, [token]);

  useEffect(() => {
    mpClient.setCallbacks({
      onLobbyUpdate: (snap) => {
        setLobby(snap);
        if (snap.phase === 'playing' && page === 'lobby') {
          setSelectedLevel(snap.levelId);
          setDifficulty(snap.difficulty);
          setIsMultiplayerMatch(true);
          setPage('game');
        }
      },
    });
  }, [mpClient, page]);

  const activeName = user?.displayName || guestName;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!authUser.trim() || !authPass) {
      setAuthError(UZ.auth.errorEmpty);
      return;
    }
    setAuthLoading(true);
    try {
      const res = await apiLogin(authUser.trim(), authPass);
      saveToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setPage('menu');
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!authUser.trim() || !authPass) {
      setAuthError(UZ.auth.errorEmpty);
      return;
    }
    if (authPass !== authConfirm) {
      setAuthError(UZ.auth.errorPasswordMismatch);
      return;
    }
    setAuthLoading(true);
    try {
      const res = await apiRegister(authUser.trim(), authDisplay.trim() || authUser.trim(), authPass);
      saveToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setPage('menu');
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthLoading(false);
    }
  };

  if (page === 'game') {
    const myIndex =
      isMultiplayerMatch && lobby
        ? Math.max(
            0,
            lobby.players.findIndex((p) => p.id === mpClient.room?.sessionId)
          )
        : 0;

    return (
      <GameScreen
        levelId={selectedLevel}
        difficulty={difficulty}
        settings={settings}
        mpClient={isMultiplayerMatch ? mpClient : null}
        spawnIndex={myIndex}
        onExitToMenu={() => {
          void mpClient.leave();
          setIsMultiplayerMatch(false);
          setLobby(null);
          setPage('menu');
        }}
        onAdvanceLevel={(nextId) => {
          setSelectedLevel(nextId);
        }}
        onMatchFinished={(escaped, elapsedSeconds) => {
          if (token) {
            void apiRecordMatch(token, selectedLevel, escaped, elapsedSeconds).then((u) => {
              if (u) setUser(u);
            });
          }
        }}
      />
    );
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#090908] text-[#e8e2d0]">
      {/* Atmospheric background layers */}
      <div
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          background:
            'radial-gradient(circle at 20% 20%, rgba(200,168,75,0.14), transparent 45%), radial-gradient(circle at 80% 75%, rgba(140,59,43,0.12), transparent 50%)',
        }}
      />
      <div className="horror-scanlines fixed inset-0 z-10 opacity-40" />

      {/* Top Navigation Bar */}
      <header className="relative z-20 border-b border-white/10 bg-[#090908]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <button
            onClick={() => setPage(user ? 'menu' : 'landing')}
            className="flex items-center gap-3 text-left"
          >
            <div className="h-3 w-3 rounded-sm bg-[#c8a84b] shadow-[0_0_12px_#c8a84b]" />
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-[#e8e2d0]">
              {UZ.gameTitle}
            </span>
          </button>

          <nav className="flex items-center gap-3 font-mono text-xs">
            <button
              onClick={() => setPage('menu')}
              className="rounded px-3 py-1.5 text-[#8c8675] hover:text-[#e8e2d0]"
            >
              {UZ.nav.home}
            </button>
            <button
              onClick={() => setPage('settings')}
              className="rounded px-3 py-1.5 text-[#8c8675] hover:text-[#e8e2d0]"
            >
              {UZ.nav.settings}
            </button>
            <button
              onClick={() => setPage('profile')}
              className="rounded px-3 py-1.5 text-[#8c8675] hover:text-[#e8e2d0]"
            >
              {UZ.nav.profile}
            </button>
            {user ? (
              <button
                onClick={() => {
                  saveToken(null);
                  setToken(null);
                  setUser(null);
                  setPage('landing');
                }}
                className="rounded border border-red-500/35 px-3 py-1.5 text-red-300 hover:bg-red-950/40"
              >
                {UZ.nav.logout}
              </button>
            ) : (
              <button
                onClick={() => {
                  setAuthError(null);
                  setPage('login');
                }}
                className="rounded border border-[#c8a84b]/50 px-3.5 py-1.5 text-[#d7be69] hover:bg-[#c8a84b]/10"
              >
                {UZ.nav.login}
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="relative z-20">
        {/* 1. LANDING PAGE */}
        {page === 'landing' && (
          <div className="mx-auto max-w-6xl px-6 py-16">
            <div className="max-w-3xl">
              <div className="inline-block rounded border border-[#c8a84b]/40 bg-[#c8a84b]/10 px-3 py-1 font-mono text-[11px] tracking-widest text-[#d7be69]">
                {UZ.landing.heroBadge}
              </div>
              <h1 className="mt-5 text-5xl font-extrabold tracking-tight text-[#e8e2d0] sm:text-6xl">
                BACKROOMS: <span className="text-[#c8a84b]">OXIRGI CHIQISH</span>
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-[#8c8675]">{UZ.tagline}</p>
              <p className="mt-2 text-sm text-[#8c8675]">{UZ.gameSubtitle}</p>

              <div className="mt-8 flex flex-wrap gap-4">
                <button
                  onClick={() => setPage('menu')}
                  className="rounded-md bg-[#c8a84b] px-8 py-4 font-mono text-sm font-bold tracking-widest text-black shadow-[0_0_25px_rgba(200,168,75,0.28)] transition hover:bg-[#d7be69]"
                >
                  {UZ.landing.playNow}
                </button>
                <button
                  onClick={() => setPage('register')}
                  className="rounded-md border border-white/20 px-7 py-4 font-mono text-sm tracking-wider text-[#e8e2d0] transition hover:bg-white/5"
                >
                  {UZ.nav.register}
                </button>
              </div>
            </div>

            {/* Mechanics */}
            <section className="mt-20">
              <h2 className="mb-6 font-mono text-xs tracking-[0.25em] text-[#c8a84b]">
                {UZ.landing.mechanicsTitle}
              </h2>
              <div className="grid gap-5 md:grid-cols-3">
                {UZ.landing.mechanics.map((m, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-white/10 bg-[#12120f]/90 p-6 transition hover:border-[#c8a84b]/40"
                  >
                    <div className="font-mono text-xs text-[#c8a84b]">0{i + 1}</div>
                    <h3 className="mt-2 text-lg font-bold text-[#e8e2d0]">{m.title}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#8c8675]">{m.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* 4 Levels Preview */}
            <section className="mt-16">
              <h2 className="mb-6 font-mono text-xs tracking-[0.25em] text-[#c8a84b]">
                {UZ.landing.featuresTitle}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {ALL_LEVELS.map((lvl) => (
                  <div
                    key={lvl.id}
                    className="flex flex-col justify-between rounded-lg border border-white/10 bg-[#12120f]/80 p-5"
                  >
                    <div>
                      <div className="font-mono text-[10px] tracking-widest text-[#c8a84b]">
                        0{lvl.order}-QAVAT
                      </div>
                      <div className="mt-1 text-base font-bold text-[#e8e2d0]">{lvl.titleUz}</div>
                      <p className="mt-2 text-xs leading-relaxed text-[#8c8675]">
                        {lvl.descriptionUz}
                      </p>
                    </div>
                    <div className="mt-4 border-t border-white/10 pt-3 font-mono text-[10px] text-[#d7be69]">
                      {lvl.monster.nameUz}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* 2. LOGIN */}
        {page === 'login' && (
          <div className="mx-auto max-w-md px-6 py-16">
            <form
              onSubmit={handleLoginSubmit}
              className="space-y-4 rounded-lg border border-[#c8a84b]/30 bg-[#12120f] p-7 shadow-2xl"
            >
              <h1 className="font-mono text-xl font-bold tracking-wider text-[#d7be69]">
                {UZ.auth.loginTitle}
              </h1>
              {authError && (
                <div className="rounded border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
                  {authError}
                </div>
              )}
              <div>
                <label className="block font-mono text-xs text-[#8c8675]">{UZ.auth.username}</label>
                <input
                  value={authUser}
                  onChange={(e) => setAuthUser(e.target.value)}
                  className="mt-1 w-full rounded border border-white/15 bg-black px-3 py-2.5 text-sm text-[#e8e2d0] focus:border-[#c8a84b] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-xs text-[#8c8675]">{UZ.auth.password}</label>
                <input
                  type="password"
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                  className="mt-1 w-full rounded border border-white/15 bg-black px-3 py-2.5 text-sm text-[#e8e2d0] focus:border-[#c8a84b] focus:outline-none"
                />
              </div>
              <button
                disabled={authLoading}
                type="submit"
                className="w-full rounded bg-[#c8a84b] py-3 font-mono text-xs font-bold tracking-widest text-black hover:bg-[#d7be69]"
              >
                {UZ.auth.loginBtn}
              </button>
              <button
                type="button"
                onClick={() => setPage('menu')}
                className="w-full rounded border border-white/20 py-2.5 font-mono text-xs text-[#e8e2d0] hover:bg-white/5"
              >
                {UZ.auth.guestBtn}
              </button>
              <div className="pt-2 text-center text-xs text-[#8c8675]">
                {UZ.auth.noAccount}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setPage('register');
                  }}
                  className="text-[#c8a84b] hover:underline"
                >
                  {UZ.auth.registerBtn}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 3. REGISTER */}
        {page === 'register' && (
          <div className="mx-auto max-w-md px-6 py-16">
            <form
              onSubmit={handleRegisterSubmit}
              className="space-y-4 rounded-lg border border-[#c8a84b]/30 bg-[#12120f] p-7 shadow-2xl"
            >
              <h1 className="font-mono text-xl font-bold tracking-wider text-[#d7be69]">
                {UZ.auth.registerTitle}
              </h1>
              {authError && (
                <div className="rounded border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
                  {authError}
                </div>
              )}
              <div>
                <label className="block font-mono text-xs text-[#8c8675]">{UZ.auth.username}</label>
                <input
                  value={authUser}
                  onChange={(e) => setAuthUser(e.target.value)}
                  className="mt-1 w-full rounded border border-white/15 bg-black px-3 py-2.5 text-sm text-[#e8e2d0]"
                />
              </div>
              <div>
                <label className="block font-mono text-xs text-[#8c8675]">
                  {UZ.auth.displayName}
                </label>
                <input
                  value={authDisplay}
                  onChange={(e) => setAuthDisplay(e.target.value)}
                  className="mt-1 w-full rounded border border-white/15 bg-black px-3 py-2.5 text-sm text-[#e8e2d0]"
                />
              </div>
              <div>
                <label className="block font-mono text-xs text-[#8c8675]">{UZ.auth.password}</label>
                <input
                  type="password"
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                  className="mt-1 w-full rounded border border-white/15 bg-black px-3 py-2.5 text-sm text-[#e8e2d0]"
                />
              </div>
              <div>
                <label className="block font-mono text-xs text-[#8c8675]">
                  {UZ.auth.confirmPassword}
                </label>
                <input
                  type="password"
                  value={authConfirm}
                  onChange={(e) => setAuthConfirm(e.target.value)}
                  className="mt-1 w-full rounded border border-white/15 bg-black px-3 py-2.5 text-sm text-[#e8e2d0]"
                />
              </div>
              <button
                disabled={authLoading}
                type="submit"
                className="w-full rounded bg-[#c8a84b] py-3 font-mono text-xs font-bold tracking-widest text-black hover:bg-[#d7be69]"
              >
                {UZ.auth.registerBtn}
              </button>
              <div className="pt-2 text-center text-xs text-[#8c8675]">
                {UZ.auth.hasAccount}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setPage('login');
                  }}
                  className="text-[#c8a84b] hover:underline"
                >
                  {UZ.auth.loginBtn}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 4. MAIN MENU */}
        {page === 'menu' && (
          <div className="mx-auto flex max-w-5xl flex-col justify-between gap-10 px-6 py-14 md:flex-row md:items-center">
            <div className="w-full max-w-md space-y-3">
              <div className="mb-6">
                <div className="font-mono text-xs tracking-widest text-[#c8a84b]">
                  XUSH KELIBSIZ, {activeName.toUpperCase()}
                </div>
                <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-[#e8e2d0]">
                  ASOSIY MENYU
                </h1>
              </div>

              <button
                onClick={() => {
                  setSelectedLevel('level01_yellow_maze');
                  setIsMultiplayerMatch(false);
                  setPage('game');
                }}
                className="w-full rounded border border-[#c8a84b] bg-[#c8a84b] px-6 py-4 text-left font-mono text-sm font-bold tracking-widest text-black transition hover:bg-[#d7be69]"
              >
                {UZ.menu.newGame}
              </button>
              <button
                onClick={() => setPage('singleplayer')}
                className="w-full rounded border border-white/15 bg-[#12120f] px-6 py-3.5 text-left font-mono text-sm font-semibold tracking-wider text-[#e8e2d0] transition hover:border-[#c8a84b]/60"
              >
                {UZ.menu.singleplayer}
              </button>
              <button
                onClick={() => setPage('multiplayer')}
                className="w-full rounded border border-white/15 bg-[#12120f] px-6 py-3.5 text-left font-mono text-sm font-semibold tracking-wider text-[#e8e2d0] transition hover:border-[#c8a84b]/60"
              >
                {UZ.menu.multiplayer}
              </button>
              <button
                onClick={() => setPage('settings')}
                className="w-full rounded border border-white/15 bg-[#12120f] px-6 py-3.5 text-left font-mono text-sm font-semibold tracking-wider text-[#e8e2d0] transition hover:border-[#c8a84b]/60"
              >
                {UZ.menu.settings}
              </button>
              <button
                onClick={() => setPage('profile')}
                className="w-full rounded border border-white/15 bg-[#12120f] px-6 py-3.5 text-left font-mono text-sm font-semibold tracking-wider text-[#e8e2d0] transition hover:border-[#c8a84b]/60"
              >
                {UZ.menu.profile}
              </button>
              <button
                onClick={() => setPage('landing')}
                className="w-full rounded border border-red-500/30 bg-[#12120f] px-6 py-3.5 text-left font-mono text-sm font-semibold tracking-wider text-red-300 transition hover:bg-red-950/30"
              >
                {UZ.menu.exit}
              </button>
            </div>

            <div className="flex-1 rounded-lg border border-[#c8a84b]/25 bg-[#12120f]/90 p-7">
              <div className="font-mono text-xs tracking-widest text-[#c8a84b]">
                BOSHQARUV TUGMALARI
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                {[
                  ['WASD', 'Harakatlanish'],
                  ['SHIFT', 'Yugurish'],
                  ['CTRL / C', 'Egilish'],
                  ['SPACE', 'Sakrash / Suzish'],
                  ['F', 'Chiroqni yoqish'],
                  ['E', 'O\'zaro ta\'sir / Yashirinish'],
                  ['TAB', '6 bo\'lmali sumka'],
                  ['ESC', 'Pauza menyusi'],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center gap-3 rounded bg-black/50 p-2.5">
                    <span className="rounded border border-[#c8a84b]/40 px-2 py-0.5 font-mono text-[11px] font-bold text-[#d7be69]">
                      {k}
                    </span>
                    <span className="text-[#e8e2d0]/85">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 5. SINGLEPLAYER */}
        {page === 'singleplayer' && (
          <SingleplayerPage
            selectedLevel={selectedLevel}
            difficulty={difficulty}
            onChangeLevel={setSelectedLevel}
            onChangeDifficulty={setDifficulty}
            onStart={() => {
              setIsMultiplayerMatch(false);
              setPage('game');
            }}
            onBack={() => setPage('menu')}
          />
        )}

        {/* 6. MULTIPLAYER */}
        {page === 'multiplayer' && (
          <MultiplayerPage
            playerName={activeName}
            mpClient={mpClient}
            onEnteredLobby={() => setPage('lobby')}
            onBack={() => setPage('menu')}
          />
        )}

        {/* 7. LOBBY */}
        {page === 'lobby' && (
          <LobbyPage
            lobby={lobby}
            mpClient={mpClient}
            onLeave={() => {
              void mpClient.leave();
              setLobby(null);
              setPage('multiplayer');
            }}
          />
        )}

        {/* 9. PROFILE */}
        {page === 'profile' && (
          <ProfilePage user={user} guestName={guestName} onBack={() => setPage('menu')} />
        )}

        {/* 10. SETTINGS */}
        {page === 'settings' && (
          <SettingsPage
            settings={settings}
            onSave={(s) => {
              setSettings(s);
              saveSettings(s);
            }}
            onBack={() => setPage('menu')}
          />
        )}
      </main>
    </div>
  );
}

export default App;
