# ADR-014 — Application de bureau en Avalonia (multiplateforme)

**Statut :** proposé, **à faire approuver par l'enseignant ou le client**. Cet ADR décrit un écart au cahier des charges.

## Contexte

Le cahier des charges (§3 et §4) demande une application de bureau en « C# .NET 8 — WPF (recommandé) ou .NET MAUI », avec HttpClient et MVVM. La première version utilisait WPF.

WPF ne se compile et ne s'exécute que sous Windows. .NET MAUI ne fournit pas de cible Linux. Une partie de l'équipe développe sous Linux, sans machine Windows. Elle ne pouvait donc ni lancer le Bureau ni vérifier son interface avant une PR. Le runner Windows de la CI ne remplace pas un essai réel de l'écran.

## Décision

L'interface du Bureau passe à **Avalonia 12** (licence MIT), sur **.NET 8** (`net8.0`). Avalonia est un framework XAML proche de WPF qui fonctionne sous Windows, macOS et Linux.

Le reste du projet ne change pas :

- C# .NET 8, MVVM avec CommunityToolkit.Mvvm et HttpClient, conformément au §4 ;
- les ViewModels, les modèles et les services (client de l'API, configuration). Ils ne dépendaient pas de WPF. Les tests xUnit qui les couvrent sont inchangés ;
- l'API, son contrat et ses contrôles de sécurité. L'API reste l'autorité pour les rôles, le magasin et la signature du code QR.

Ce qui change :

- les vues sont réécrites en XAML Avalonia (`.axaml`), avec des liaisons compilées ;
- le bon de préparation est un fichier HTML ouvert dans le navigateur, qui lance l'impression. Il remplace le `FlowDocument` de WPF, qui n'existe pas sous Avalonia ;
- les tests ciblent `net8.0` au lieu de `net8.0-windows` et s'exécutent sur les trois systèmes.

## Conséquences

- **Positives :**
  - toute l'équipe lance, teste et démontre le Bureau sur son poste ;
  - le même code produit un exécutable Windows (`win-x64`), macOS (`osx-arm64`) ou Linux (`linux-x64`).
- **Négatives :**
  - c'est un écart à la lettre du §3, qui doit être accepté avant la livraison ;
  - Avalonia est moins répandu que WPF dans les offres d'emploi. Le passage à WPF reste toutefois simple, puisque les ViewModels ne changent pas.
- **Retour possible à WPF :** il suffit de réécrire les vues. La logique et les tests ne bougent pas.

## Alternatives écartées

- **Garder WPF :** l'application ne s'exécute que sous Windows, et l'équipe ne peut ni l'utiliser ni la vérifier sous Linux.
- **.NET MAUI :** pas de cible Linux, et une interface pensée d'abord pour le mobile.
- **Machine virtuelle ou Wine :** demande une installation sur les postes, ce qu'on veut éviter, et fonctionne mal avec WPF.
