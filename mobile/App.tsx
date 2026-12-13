// Import par graisse : seules les quatre polices utilisées entrent dans l'application.
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { useFonts } from "expo-font";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AppShell } from "./src/AppShell";
import { deviceLanguage, type Language } from "./src/i18n";
import { AppProvider, LANGUAGE_KEY } from "./src/state/AppContext";
import { NavigationProvider } from "./src/state/Navigation";
import { colors } from "./src/theme/tokens";

export default function App() {
  const [language, setLanguage] = useState<Language | null>(null);
  // Si la police ne se charge pas, l'application s'affiche avec la police du système.
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
  });

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(LANGUAGE_KEY)
      .catch(() => null)
      .then((value) => {
        if (active)
          setLanguage(
            value === "fr" || value === "en" ? value : deviceLanguage(),
          );
      });
    return () => {
      active = false;
    };
  }, []);

  if (language === null || (!fontsLoaded && !fontError)) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator color={colors.onGreen} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AppProvider initialLanguage={language}>
        <NavigationProvider>
          <AppShell />
        </NavigationProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.green900,
  },
});
