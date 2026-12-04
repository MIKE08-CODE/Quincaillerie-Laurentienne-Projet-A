import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Button,
  Platform,
  StatusBar as NativeStatusBar,
  StyleSheet,
  View,
} from "react-native";

import { deviceLanguage, type Language } from "./src/i18n";
import { CustomerApp } from "./src/screens/CustomerApp";

const LANGUAGE_KEY = "ql-language";

export default function App() {
  const [lang, setLanguage] = useState<Language | null>(null);
  const saved = useRef(Promise.resolve());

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

  function changeLanguage(next: Language) {
    setLanguage(next);
    saved.current = saved.current
      .then(() => SecureStore.setItemAsync(LANGUAGE_KEY, next))
      .catch(() => undefined);
  }

  return (
    <View style={styles.safe}>
      <StatusBar style="dark" />
      {lang === null ? (
        <ActivityIndicator />
      ) : (
        <>
          <View style={styles.languages}>
            <Button
              title="Français"
              disabled={lang === "fr"}
              onPress={() => changeLanguage("fr")}
            />
            <Button
              title="English"
              disabled={lang === "en"}
              onPress={() => changeLanguage("en")}
            />
          </View>
          <CustomerApp lang={lang} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  languages: { flexDirection: "row", justifyContent: "flex-end" },
  safe: {
    flex: 1,
    backgroundColor: "#f7f6f2",
    paddingTop:
      Platform.OS === "android" ? (NativeStatusBar.currentHeight ?? 0) : 48,
  },
});
