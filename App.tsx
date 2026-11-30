import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, FOCUS_TAGS, MODE_META } from './src/constants/theme';
import { CircularTimer } from './src/components/CircularTimer';
import { SoundMixerBar } from './src/components/SoundMixerBar';
import { StatsScreen } from './src/components/StatsScreen';
import { SettingsModal } from './src/components/SettingsModal';
import { useAmbientAudio } from './src/hooks/useAmbientAudio';
import {
  clearAllSessions,
  DEFAULT_SETTINGS,
  loadSessions,
  loadSettings,
  saveSessions,
  saveSettings,
} from './src/storage/sessionStorage';
import type {
  FocusSession,
  FocusTag,
  SoundId,
  TimerMode,
  TimerSettings,
} from './src/types';

type ActiveTab = 'timer' | 'stats';

function getModeDurationSeconds(mode: TimerMode, settings: TimerSettings): number {
  if (mode === 'focus') return settings.focusMinutes * 60;
  if (mode === 'shortBreak') return settings.shortBreakMinutes * 60;
  return settings.longBreakMinutes * 60;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('timer');
  const [settings, setSettings] = useState<TimerSettings>(DEFAULT_SETTINGS);
  const [sessions, setSessions] = useState<FocusSession[]>([]);

  const [mode, setMode] = useState<TimerMode>('focus');
  const [selectedTag, setSelectedTag] = useState<FocusTag>('Deep Work');
  const [completedInCycle, setCompletedInCycle] = useState(0);

  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_SETTINGS.focusMinutes * 60);
  const [isRunning, setIsRunning] = useState(false);

  const [activeSound, setActiveSound] = useState<SoundId>('none');
  const [volume, setVolume] = useState(0.6);
  const [settingsVisible, setSettingsVisible] = useState(false);

  const endTimeRef = useRef<number | null>(null);
  const { playChime } = useAmbientAudio(activeSound, volume, isRunning);

  useEffect(() => {
    Promise.all([loadSettings(), loadSessions()]).then(([loadedSettings, loadedSessions]) => {
      setSettings(loadedSettings);
      setSessions(loadedSessions);
      setSecondsLeft(getModeDurationSeconds('focus', loadedSettings));
    });
  }, []);

  const triggerHaptic = useCallback(
    (type: 'light' | 'success') => {
      if (!settings.hapticsEnabled) return;
      if (type === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    },
    [settings.hapticsEnabled]
  );

  const handleSessionComplete = useCallback(() => {
    setIsRunning(false);
    endTimeRef.current = null;

    if (settings.chimeEnabled) {
      playChime();
    }
    triggerHaptic('success');

    if (mode === 'focus') {
      const newSession: FocusSession = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        completedAt: new Date().toISOString(),
        durationMinutes: settings.focusMinutes,
        tag: selectedTag,
      };
      setSessions((prev) => {
        const next = [newSession, ...prev];
        saveSessions(next).catch(() => {});
        return next;
      });

      const nextCycleCount = completedInCycle + 1;
      const nextMode: TimerMode = nextCycleCount % 4 === 0 ? 'longBreak' : 'shortBreak';
      setCompletedInCycle(nextCycleCount % 4);
      setMode(nextMode);
      const nextDuration = getModeDurationSeconds(nextMode, settings);
      setSecondsLeft(nextDuration);

      if (settings.autoStartBreaks) {
        endTimeRef.current = Date.now() + nextDuration * 1000;
        setIsRunning(true);
      }
    } else {
      setMode('focus');
      setSecondsLeft(getModeDurationSeconds('focus', settings));
    }
  }, [
    mode,
    settings,
    selectedTag,
    completedInCycle,
    playChime,
    triggerHaptic,
  ]);

  // Wall-clock accurate countdown
  useEffect(() => {
    if (!isRunning) return;

    if (endTimeRef.current === null) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
    }

    const interval = setInterval(() => {
      if (endTimeRef.current === null) return;
      const remaining = Math.ceil((endTimeRef.current - Date.now()) / 1000);
      if (remaining <= 0) {
        clearInterval(interval);
        handleSessionComplete();
      } else {
        setSecondsLeft(remaining);
      }
    }, 250);

    return () => clearInterval(interval);
  }, [isRunning, handleSessionComplete]);

  // Sync immediately when returning from background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isRunning && endTimeRef.current !== null) {
        const remaining = Math.ceil((endTimeRef.current - Date.now()) / 1000);
        if (remaining <= 0) {
          handleSessionComplete();
        } else {
          setSecondsLeft(remaining);
        }
      }
    });
    return () => sub.remove();
  }, [isRunning, handleSessionComplete]);

  const toggleTimer = () => {
    triggerHaptic('light');
    if (isRunning) {
      endTimeRef.current = null;
      setIsRunning(false);
    } else {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
      setIsRunning(true);
    }
  };

  const resetTimer = () => {
    triggerHaptic('light');
    endTimeRef.current = null;
    setIsRunning(false);
    setSecondsLeft(getModeDurationSeconds(mode, settings));
  };

  const switchMode = (nextMode: TimerMode) => {
    triggerHaptic('light');
    endTimeRef.current = null;
    setIsRunning(false);
    setMode(nextMode);
    setSecondsLeft(getModeDurationSeconds(nextMode, settings));
  };

  const handleSaveSettings = (next: TimerSettings) => {
    setSettings(next);
    saveSettings(next).catch(() => {});
    if (!isRunning) {
      setSecondsLeft(getModeDurationSeconds(mode, next));
    }
  };

  const handleClearHistory = () => {
    setSessions([]);
    clearAllSessions().catch(() => {});
  };

  const meta = MODE_META[mode];
  const totalSeconds = getModeDurationSeconds(mode, settings);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <StatusBar style="light" />

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={[styles.brandDot, { backgroundColor: meta.accent }]} />
            <Text style={styles.brandTitle}>FocusFlow</Text>
          </View>
          <TouchableOpacity
            onPress={() => setSettingsVisible(true)}
            style={styles.iconBtn}
            accessibilityLabel="Open timer settings"
          >
            <Ionicons name="options-outline" size={22} color={COLORS.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Main Content */}
        {activeTab === 'timer' ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.timerContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Mode Switcher */}
            <View style={styles.modeTabs}>
              {(['focus', 'shortBreak', 'longBreak'] as TimerMode[]).map((m) => {
                const active = mode === m;
                return (
                  <TouchableOpacity
                    key={m}
                    onPress={() => switchMode(m)}
                    style={[
                      styles.modeTab,
                      active && { backgroundColor: COLORS.surfaceElevated },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
                        active && { color: MODE_META[m].accent, fontWeight: '700' },
                      ]}
                    >
                      {MODE_META[m].label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Circular Timer */}
            <CircularTimer
              secondsLeft={secondsLeft}
              totalSeconds={totalSeconds}
              accentColor={meta.accent}
              modeLabel={meta.label}
              subtitle={meta.subtitle}
            />

            {/* Pomodoro Cycle Dots */}
            <View style={styles.cycleRow}>
              {[0, 1, 2, 3].map((idx) => (
                <View
                  key={idx}
                  style={[
                    styles.cycleDot,
                    idx < completedInCycle && { backgroundColor: COLORS.focus },
                  ]}
                />
              ))}
              <Text style={styles.cycleLabel}>{completedInCycle}/4 until long break</Text>
            </View>

            {/* Primary Controls */}
            <View style={styles.controlsRow}>
              <TouchableOpacity
                onPress={resetTimer}
                style={styles.secondaryBtn}
                accessibilityLabel="Reset timer"
              >
                <Ionicons name="refresh" size={22} color={COLORS.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={toggleTimer}
                style={[styles.primaryBtn, { backgroundColor: meta.accent }]}
                accessibilityLabel={isRunning ? 'Pause timer' : 'Start timer'}
              >
                <Ionicons
                  name={isRunning ? 'pause' : 'play'}
                  size={28}
                  color="#FFFFFF"
                />
                <Text style={styles.primaryBtnText}>
                  {isRunning ? 'Pause' : 'Start'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  switchMode(mode === 'focus' ? 'shortBreak' : 'focus')
                }
                style={styles.secondaryBtn}
                accessibilityLabel="Skip to next mode"
              >
                <Ionicons
                  name="play-skip-forward"
                  size={20}
                  color={COLORS.textSecondary}
                />
              </TouchableOpacity>
            </View>

            {/* Focus Tag Selector */}
            {mode === 'focus' && (
              <View style={styles.tagsCard}>
                <Text style={styles.sectionLabel}>Session Tag</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.tagsRow}
                >
                  {FOCUS_TAGS.map((tag) => {
                    const selected = selectedTag === tag;
                    return (
                      <TouchableOpacity
                        key={tag}
                        onPress={() => setSelectedTag(tag)}
                        style={[
                          styles.tagChip,
                          selected && {
                            borderColor: COLORS.focus,
                            backgroundColor: `${COLORS.focus}20`,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.tagChipText,
                            selected && { color: COLORS.textPrimary, fontWeight: '700' },
                          ]}
                        >
                          {tag}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {/* Ambient Sound Mixer */}
            <SoundMixerBar
              activeSound={activeSound}
              onSelectSound={setActiveSound}
              volume={volume}
              onChangeVolume={setVolume}
              accentColor={meta.accent}
            />
          </ScrollView>
        ) : (
          <StatsScreen
            sessions={sessions}
            dailyGoalMinutes={settings.dailyGoalMinutes}
            onClearHistory={handleClearHistory}
          />
        )}

        {/* Bottom Navigation */}
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={styles.tabItem}
            onPress={() => setActiveTab('timer')}
          >
            <Ionicons
              name={activeTab === 'timer' ? 'timer' : 'timer-outline'}
              size={22}
              color={activeTab === 'timer' ? meta.accent : COLORS.textMuted}
            />
            <Text
              style={[
                styles.tabText,
                activeTab === 'timer' && { color: meta.accent, fontWeight: '700' },
              ]}
            >
              Focus
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tabItem}
            onPress={() => setActiveTab('stats')}
          >
            <Ionicons
              name={activeTab === 'stats' ? 'bar-chart' : 'bar-chart-outline'}
              size={22}
              color={activeTab === 'stats' ? meta.accent : COLORS.textMuted}
            />
            <Text
              style={[
                styles.tabText,
                activeTab === 'stats' && { color: meta.accent, fontWeight: '700' },
              ]}
            >
              Stats
            </Text>
          </TouchableOpacity>
        </View>

        <SettingsModal
          visible={settingsVisible}
          settings={settings}
          onClose={() => setSettingsVisible(false)}
          onSave={handleSaveSettings}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  brandTitle: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 18,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  modeTabText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  cycleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  cycleDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.surfaceElevated,
  },
  cycleLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginLeft: 4,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 34,
    paddingVertical: 15,
    borderRadius: 999,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagsCard: {
    gap: 8,
  },
  sectionLabel: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  tagsRow: {
    gap: 8,
  },
  tagChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tagChipText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
});
