import { useCallback, useEffect, useRef, useState } from 'react';
import { TabBar } from './components/TabBar';
import { setupOffline } from './lib/offline';
import type { ScreenName } from './lib/screens';
import { addTrip, clearTrips, deleteTrip, listTrips, restoreTrip, loadSettings, saveSettings } from './lib/storage';
import type { Calibration as Calib, Settings, Trip } from './lib/types';
import { say, unlockAudio } from './lib/voice';
import { fmt0 } from './lib/format';
import { safePct } from './lib/format';
import { Calibration } from './screens/Calibration';
import { Drive } from './screens/Drive';
import { Home } from './screens/Home';
import { Recap } from './screens/Recap';
import { SettingsScreen } from './screens/Settings';
import { Trips } from './screens/Trips';

export function App() {
  const [screen, setScreen] = useState<ScreenName>('home');
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [recap, setRecap] = useState<{ trip: Trip; back: ScreenName } | null>(null);
  const [calibThenDrive, setCalibThenDrive] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [removed, setRemoved] = useState<Trip | null>(null);
  const removedTimer = useRef<number | undefined>(undefined);

  const refresh = useCallback(() => {
    void listTrips().then(setTrips);
  }, []);

  useEffect(() => {
    refresh();
    setupOffline(setOfflineReady);
  }, [refresh]);

  const updateSettings = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
  };

  const start = () => {
    unlockAudio();
    if (!settings.calibrated && !settings.demo) {
      setCalibThenDrive(true);
      setScreen('calib');
      return;
    }
    setScreen('drive');
  };

  const openCalib = () => {
    setCalibThenDrive(false);
    setScreen('calib');
  };

  const saveCalib = (calib: Calib) => {
    updateSettings({ ...settings, calib, calibrated: true });
    setScreen(calibThenDrive ? 'drive' : 'home');
    setCalibThenDrive(false);
  };

  const endTrip = async (trip: Trip) => {
    const saved = await addTrip(trip);
    const p = safePct(saved);
    if (p !== null && settings.voice) say(`${fmt0(p)} % du trajet en zone sûre.`);
    setRecap({ trip: saved, back: 'home' });
    setScreen('recap');
    refresh();
  };

  const openTrip = (trip: Trip, back: ScreenName) => {
    setRecap({ trip, back });
    setScreen('recap');
  };

  const removeTrip = async (trip: Trip, back: ScreenName) => {
    if (trip.id === undefined) return;
    await deleteTrip(trip.id);
    refresh();
    setRecap(null);
    setScreen(back);
    setRemoved(trip);
    window.clearTimeout(removedTimer.current);
    removedTimer.current = window.setTimeout(() => setRemoved(null), 6000);
  };

  const undoRemove = async () => {
    if (!removed) return;
    window.clearTimeout(removedTimer.current);
    const trip = removed;
    setRemoved(null);
    await restoreTrip(trip);
    refresh();
  };

  useEffect(() => () => window.clearTimeout(removedTimer.current), []);

  const tabbed = screen === 'home' || screen === 'trips' || screen === 'settings';

  return (
    <div id="app" className={screen === 'drive' ? 'wide' : undefined}>
      {screen === 'home' && (
        <Home settings={settings} trips={trips} onStart={start} onCalibrate={openCalib} onOpenTrip={(t) => openTrip(t, 'home')} />
      )}
      {screen === 'drive' && <Drive settings={settings} offlineReady={offlineReady} onStop={(t) => void endTrip(t)} />}
      {screen === 'recap' && recap && (
        <Recap trip={recap.trip} onDone={() => setScreen(recap.back)} onDelete={() => removeTrip(recap.trip, recap.back)} />
      )}
      {screen === 'trips' && <Trips trips={trips} onOpen={(t) => openTrip(t, 'trips')} />}
      {screen === 'settings' && (
        <SettingsScreen
          settings={settings}
          onChange={updateSettings}
          onCalibrate={openCalib}
          onClearTrips={async () => {
            await clearTrips();
            refresh();
          }}
          offlineReady={offlineReady}
          tripCount={trips.length}
        />
      )}
      {screen === 'calib' && (
        <Calibration
          settings={settings}
          saveLabel={calibThenDrive ? 'Enregistrer et démarrer' : 'Enregistrer'}
          onSave={saveCalib}
          onCancel={() => setScreen('home')}
        />
      )}
      {removed && tabbed && (
        <div className="toast toast-undo" role="status">
          <span>Trajet supprimé.</span>
          <button type="button" onClick={() => void undoRemove()}>
            Annuler
          </button>
        </div>
      )}
      {tabbed && <TabBar current={screen} onNavigate={setScreen} />}
    </div>
  );
}
