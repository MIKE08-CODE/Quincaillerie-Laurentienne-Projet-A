/*
 * Environnement de test (#156, étape 1).
 *
 * Langue de l'appareil : `deviceLanguage()` lit `Intl…resolvedOptions().locale`. Sur un poste ou un
 * runner GitHub en anglais (`en-US`), l'application s'afficherait en anglais et les tests, écrits en
 * français (ENF-10 : français par défaut), dépendraient de la machine. On fixe donc une locale
 * francophone. Les tests qui vérifient l'anglais le font explicitement.
 */
const realResolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
jest
  .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
  .mockImplementation(function resolvedOptions() {
    return { ...realResolvedOptions.call(this), locale: "fr-CA" };
  });

/* Simulations des modules natifs absents de l'environnement de test. */
jest.mock(
  "react-native-safe-area-context",
  () => require("react-native-safe-area-context/jest/mock").default,
);

jest.mock("expo-font", () => ({ useFonts: () => [true, null] }));
jest.mock("@expo-google-fonts/geist/400Regular", () => ({
  Geist_400Regular: 1,
}));
jest.mock("@expo-google-fonts/geist/500Medium", () => ({ Geist_500Medium: 2 }));
jest.mock("@expo-google-fonts/geist/600SemiBold", () => ({
  Geist_600SemiBold: 3,
}));
jest.mock("@expo-google-fonts/geist/700Bold", () => ({ Geist_700Bold: 4 }));

jest.mock("expo-brightness", () => ({
  getBrightnessAsync: jest.fn(async () => 0.5),
  setBrightnessAsync: jest.fn(async () => undefined),
}));

jest.mock("@stripe/stripe-react-native", () => ({
  initStripe: jest.fn(async () => undefined),
  useStripe: () => ({
    initPaymentSheet: jest.fn(async () => ({})),
    presentPaymentSheet: jest.fn(async () => ({})),
  }),
}));

jest.mock("react-native-qrcode-svg", () => () => null);

jest.mock("expo-crypto", () => ({
  randomUUID: () => "00000000-0000-4000-8000-000000000000",
}));
