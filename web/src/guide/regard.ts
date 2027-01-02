// Où regarde le téléphone : ses capteurs donnent trois angles, la scène 3D a besoin d'une rotation.
import * as THREE from "three";
import { ECRAN, RECUL } from "./plateau.ts";

const [E, Q] = [new THREE.Euler(), new THREE.Quaternion()];
/** la caméra est au dos du téléphone, pas sur sa tranche */
const DOS = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const AXE = new THREE.Vector3(0, 0, 1);

/** Angles de `deviceorientation` et de l'écran, en degrés, vers la rotation de la caméra. */
export function rotation(alpha: number, beta: number, gamma: number, ecran: number, vers = new THREE.Quaternion()): THREE.Quaternion {
  const r = THREE.MathUtils.degToRad;
  E.set(r(beta), r(alpha), -r(gamma), "YXZ");
  return vers.setFromEuler(E).multiply(DOS).multiply(Q.setFromAxisAngle(AXE, -r(ecran)));
}

/** La direction visée, à plat : 0 vers -z, positif vers la gauche. */
export function lacet(q: THREE.Quaternion): number {
  const v = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  // téléphone à plat vers le sol ou le plafond : c'est le haut de l'écran qui donne la direction
  if (Math.abs(v.y) > 0.96) {
    const sens = v.y < 0 ? 1 : -1;
    v.set(0, 1, 0).applyQuaternion(q).multiplyScalar(sens);
  }
  return Math.atan2(-v.x, -v.z);
}

/** Angle de vue vertical de l'image affichée, quand la vidéo remplit l'écran en étant rognée. */
export function angleVertical(video: { l: number; h: number }, vue: { l: number; h: number }, grandCote = 63): number {
  const t = Math.tan(THREE.MathUtils.degToRad(grandCote / 2));
  // tangentes du demi-angle de la vidéo entière
  const haut = video.h >= video.l ? t : (t * video.h) / video.l;
  const echelle = Math.max(vue.l / video.l, vue.h / video.h);
  return THREE.MathUtils.radToDeg(2 * Math.atan((haut * vue.h) / (video.h * echelle)));
}

/** À quelle hauteur on tient le téléphone : sans WebXR, on ne peut pas la mesurer. */
export const HAUTEUR = 1.45;
/** le haut de ses cheveux, et de quoi respirer ; l'écran, un peu plus haut, est derrière lui */
const CHEVEUX = 1.86;
/** le bout de ses chaussures */
const DEVANT = 0.14;
/**
 * Pour le voir en entier, lui et l'écran derrière lui, entre le texte du bas et les boutons du haut : à quelle distance
 * le placer, et de combien pencher la vue vers le sol quand les capteurs ne le disent pas.
 * `demi` : tangente du demi-angle de vue vertical ; `bas` et `haut` : la place libre, de -1 à 1.
 */
export function cadrer(demi: number, bas: number, haut: number, auMoins: number): { distance: number; penche: number } {
  const [sous, sur] = [Math.atan(-bas * demi), Math.atan(haut * demi)];
  const pieds = (d: number) => Math.atan(HAUTEUR / (d - DEVANT));
  const tete = (d: number) => Math.max(Math.atan((CHEVEUX - HAUTEUR) / d), Math.atan((ECRAN.bas + ECRAN.haut + 0.03 - HAUTEUR) / (d + RECUL)));
  let distance = auMoins;
  while (distance < 3.6 && pieds(distance) + tete(distance) > sous + sur) distance += 0.05;
  const [moins, plus] = [pieds(distance) - sous, sur - tete(distance)];
  // trop peu de place pour tout : sa tête d'abord ; s'il en reste, on l'y remonte un peu
  return { distance, penche: Math.max(0, plus < moins ? plus : moins + 0.35 * (plus - moins)) };
}
