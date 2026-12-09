// Préchargement des composants React Native utilisés par l'application (issue #164).
//
// `react-native` expose ses composants par des accesseurs paresseux : sans ce fichier,
// le premier rendu d'un fichier de test charge et transforme environ 210 modules
// internes pendant le test lui-même (22,8 s à cache vide sous Windows), au-delà du
// délai de 5 s. Ce fichier s'exécute avant les tests et n'est pas compté dans leur
// délai. Il ne modifie aucun comportement : il ne fait que lire les accesseurs.
const ReactNative = require("react-native");

for (const name of [
  "ActivityIndicator",
  "Button",
  "FlatList",
  "Image",
  "Modal",
  "Platform",
  "Pressable",
  "RefreshControl",
  "ScrollView",
  "StatusBar",
  "StyleSheet",
  "Text",
  "TextInput",
  "View",
]) {
  void ReactNative[name];
}
