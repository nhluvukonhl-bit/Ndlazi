import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StatusBar, StyleSheet } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as SplashScreen from "expo-splash-screen";
import { useFonts, Sora_700Bold } from "@expo-google-fonts/sora";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import {
  IBMPlexMono_400Regular,
  IBMPlexMono_500Medium,
  IBMPlexMono_600SemiBold,
} from "@expo-google-fonts/ibm-plex-mono";

import Logomark from "./src/components/Logomark";
import BottomNav from "./src/components/BottomNav";
import HomeScreen from "./src/screens/HomeScreen";
import SignalsScreen from "./src/screens/SignalsScreen";
import HistoryScreen from "./src/screens/HistoryScreen";
import MarketScreen from "./src/screens/MarketScreen";
import ProfileScreen from "./src/screens/ProfileScreen";
import { colors } from "./src/theme";
import { loadHistory, saveHistory } from "./src/storage";

SplashScreen.preventAutoHideAsync();

export default function App() {
  const [tab, setTab] = useState("home");
  const [history, setHistory] = useState([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const [fontsLoaded] = useFonts({
    Sora_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
    IBMPlexMono_600SemiBold,
  });

  useEffect(() => {
    (async () => {
      const entries = await loadHistory();
      setHistory(entries);
      setHistoryLoaded(true);
    })();
  }, []);

  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded) await SplashScreen.hideAsync();
  }, [fontsLoaded]);

  const persist = async (next) => {
    setHistory(next);
    await saveHistory(next);
  };

  const onNewSignal = (parsed) => {
    const entry = {
      id: `sig_${Date.now()}`,
      timestamp: Date.now(),
      timeLabel: "just now",
      status: "Active",
      ...parsed,
    };
    persist([entry, ...history]);
  };

  const onMark = (id, newStatus) => {
    const next = history.map((h) => (h.id === id ? { ...h, status: newStatus } : h));
    persist(next);
  };

  const onClearHistory = () => persist([]);

  if (!fontsLoaded) return null;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} onLayout={onLayoutRootView}>
        <StatusBar barStyle="light-content" backgroundColor={colors.bg} />

        <View style={styles.masthead}>
          <Logomark />
          <View style={{ marginLeft: 12 }}>
            <Text style={styles.brand}>
              Ndlazi <Text style={{ color: colors.gold }}>AI</Text>
            </Text>
            <Text style={styles.tagline}>GOLD (XAU/USD) SIGNAL INTELLIGENCE</Text>
          </View>
        </View>

        <View style={{ flex: 1 }}>
          {tab === "home" && <HomeScreen onNewSignal={onNewSignal} />}
          {tab === "signals" && <SignalsScreen history={history} loaded={historyLoaded} onMark={onMark} />}
          {tab === "history" && <HistoryScreen history={history} loaded={historyLoaded} onMark={onMark} />}
          {tab === "market" && <MarketScreen active={tab === "market"} />}
          {tab === "profile" && <ProfileScreen onClearHistory={onClearHistory} />}
        </View>

        <BottomNav tab={tab} setTab={setTab} />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  masthead: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  brand: { fontFamily: "Sora_700Bold", fontSize: 19, color: colors.text },
  tagline: { fontFamily: "IBMPlexMono_400Regular", fontSize: 10, color: colors.textFaint, marginTop: 1, letterSpacing: 0.5 },
});
