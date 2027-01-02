import { lazy, Suspense, useEffect } from "react";
import { DemandeAccord } from "./components/Accord";
import { parseScannedCode } from "./lib/outils";
import { t, type Key } from "./lib/i18n";
import { PASSEPORT_EXEMPLE } from "./lib/passeportExemple";
import { parseRoute, useRoute } from "./lib/router";
import { AlternativesScreen } from "./screens/AlternativesScreen";
import { AvisAtelierScreen } from "./screens/AvisAtelierScreen";
import { AvisScreen } from "./screens/AvisScreen";
import { ContributeScreen } from "./screens/ContributeScreen";
import { DetailsScreen } from "./screens/DetailsScreen";
import { FabricantsScreen } from "./screens/FabricantsScreen";
import { LegalScreen } from "./screens/LegalScreen";
import { LabelScreen } from "./screens/LabelScreen";
import { NotFoundScreen } from "./screens/NotFoundScreen";
import { ManageScreen } from "./screens/ManageScreen";
import { PassportScreen } from "./screens/PassportScreen";
import { ProductScreen } from "./screens/ProductScreen";
import { PubliciteScreen } from "./screens/PubliciteScreen";
import { ScanScreen } from "./screens/ScanScreen";
import { RayonScreen } from "./screens/RayonScreen";
import { SelectionScreen } from "./screens/SelectionScreen";
import { SocialProofsScreen } from "./screens/SocialProofsScreen";
// styles de la réalité augmentée (écran caméra et aperçu de l'accueil)
import "./ar.css";

// L'écran caméra (avec le décodeur de codes-barres) est chargé à part.
const ArScanScreen = lazy(() => import("./screens/ArScanScreen"));
// Lecture de l'étiquette en direct dans la caméra (moteur de lecture chargé à la demande)
const LabelLiveScreen = lazy(() => import("./screens/LabelLiveScreen"));
// Page de l'équipe VeriTrace (vérification des passeports et des preuves sociales), chargée à part
const EquipeScreen = lazy(() => import("./screens/EquipeScreen"));
// Tableau des études anonymes de l'équipe (graphiques), chargé à part
const EtudesScreen = lazy(() => import("./screens/EtudesScreen"));
// Étude vue par un professionnel (démonstration réservée à l'équipe tant qu'elle n'est pas publiée), chargée à part
const EtudeProScreen = lazy(() => import("./screens/EtudeProScreen"));
// Essai du magasin en 3D : page sans lien depuis l'application, moteur 3D chargé seulement ici
const MagasinScreen = lazy(() => import("./screens/MagasinScreen"));

// QR code imprimé sur une étiquette (GS1 Digital Link : https://…/01/<GTIN>?passeport=…), ouvert avec
// l'appareil photo du téléphone : on redirige vers la page du passeport ou la fiche du vêtement.
if (/^\/01\/\d{8,14}/.test(window.location.pathname)) {
  const scanned = parseScannedCode(window.location.href);
  const target = scanned?.kind === "passport" ? `/passeport/${scanned.id}` : scanned?.kind === "gtin" ? `/p/${scanned.gtin}` : "/";
  window.history.replaceState(null, "", `/#${target}`);
}

const SCREEN_TITLES: Record<ReturnType<typeof parseRoute>["name"], Key> = {
  scan: "title.scan",
  ar: "title.ar",
  product: "title.product",
  details: "title.details",
  alternatives: "title.alternatives",
  selection: "title.selection",
  ads: "title.ads",
  notFound: "title.notFound",
  contribute: "title.contribute",
  label: "title.label",
  labelLive: "title.labelLive",
  makers: "title.makers",
  passportExample: "title.passport",
  socialProofs: "title.socialProofs",
  makerFeedback: "title.makerFeedback",
  workshopFeedback: "title.workshopFeedback",
  team: "title.team",
  // page réservée à l'équipe, en français seulement : même titre que la page Équipe
  studies: "title.team",
  studyPro: "title.team",
  store: "title.selection",
  passport: "title.passport",
  manage: "title.manage",
  legal: "title.legal",
};

/** Pages où la question de l'accord n'est pas posée : informations légales (à lire avant de répondre) et équipe. */
const SANS_QUESTION = new Set<ReturnType<typeof parseRoute>["name"]>(["legal", "team", "studies", "studyPro", "store"]);

export default function App() {
  const path = useRoute();
  const { name } = parseRoute(path);
  return (
    <>
      <Ecran path={path} />
      {!SANS_QUESTION.has(name) && <DemandeAccord />}
    </>
  );
}

function Ecran({ path }: { path: string }) {
  const route = parseRoute(path);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);

  // Titre de l'onglet par écran (lecteurs d'écran, historique, favoris)
  useEffect(() => {
    // le magasin est une page d'essai, en français seulement
    document.title = `${route.name === "store" ? "Le magasin" : t(SCREEN_TITLES[route.name])} · VeriTrace`;
  }, [route.name]);

  switch (route.name) {
    case "product":
      return <ProductScreen key={route.ean} ean={route.ean} />;
    case "details":
      return <DetailsScreen key={path} ean={route.ean} initialTab={route.tab} />;
    case "alternatives":
      return <AlternativesScreen key={route.ean} ean={route.ean} />;
    case "ads":
      return <PubliciteScreen />;
    case "selection":
      return route.rayon ? <RayonScreen rayon={route.rayon} /> : <SelectionScreen />;
    case "notFound":
      return <NotFoundScreen key={route.ean} ean={route.ean} />;
    case "contribute":
      return <ContributeScreen key={route.ean} ean={route.ean} />;
    case "label":
      return <LabelScreen key={route.ean ?? "sans-code"} ean={route.ean} />;
    case "labelLive":
      return (
        <Suspense fallback={<div className="ar"><p className="ar-status">{t("common.openingCamera")}</p></div>}>
          <LabelLiveScreen key={route.ean ?? "sans-code"} ean={route.ean} />
        </Suspense>
      );
    case "makers":
      return <FabricantsScreen />;
    case "passportExample":
      return <PassportScreen key="exemple" id={PASSEPORT_EXEMPLE.id} exemple={PASSEPORT_EXEMPLE} />;
    case "socialProofs":
      return <SocialProofsScreen />;
    case "makerFeedback":
      return <AvisScreen />;
    case "workshopFeedback":
      return <AvisAtelierScreen />;
    case "team":
      return (
        <Suspense fallback={<div className="screen" />}>
          <EquipeScreen />
        </Suspense>
      );
    case "studies":
      return (
        <Suspense fallback={<div className="screen" />}>
          <EtudesScreen />
        </Suspense>
      );
    case "studyPro":
      return (
        <Suspense fallback={<div className="screen" />}>
          <EtudeProScreen />
        </Suspense>
      );
    case "store":
      return (
        <Suspense fallback={<div className="screen" />}>
          <MagasinScreen />
        </Suspense>
      );
    case "passport":
      return <PassportScreen key={route.id} id={route.id} />;
    case "manage":
      return <ManageScreen key={route.id} id={route.id} manageKey={route.key} />;
    case "legal":
      return <LegalScreen key={route.page} page={route.page} />;
    case "ar":
      return (
        <Suspense fallback={<div className="ar"><p className="ar-status">{t("common.openingCamera")}</p></div>}>
          <ArScanScreen />
        </Suspense>
      );
    default:
      return <ScanScreen />;
  }
}
