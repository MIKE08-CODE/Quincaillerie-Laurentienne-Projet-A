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
