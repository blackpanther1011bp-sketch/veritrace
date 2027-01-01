import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { angleVertical, lacet, rotation } from "./regard.ts";

const vise = (a: number, b: number, g: number, e = 0) => new THREE.Vector3(0, 0, -1).applyQuaternion(rotation(a, b, g, e));
const proche = (v: THREE.Vector3, x: number, y: number, z: number) => assert.ok(v.distanceTo(new THREE.Vector3(x, y, z)) < 1e-6, v.toArray().join(" "));

test("téléphone tenu droit : la caméra regarde l'horizon ; penché, elle regarde le sol", () => {
  proche(vise(0, 90, 0), 0, 0, -1);
  proche(vise(0, 0, 0), 0, -1, 0); // posé à plat, écran vers le haut
  proche(vise(90, 90, 0), -1, 0, 0); // un quart de tour vers la gauche
  assert.ok(vise(0, 70, 0).y < -0.3);
});

test("téléphone couché : même regard, image redressée", () => {
  // à l'horizontale, tourné vers la gauche : gamma -90, l'écran a pivoté de 90°
  const q = rotation(0, 0, -90, 90);
  assert.ok(Math.abs(new THREE.Vector3(0, 0, -1).applyQuaternion(q).y) < 1e-6);
  assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(q).y > 0.999);
});

test("la direction à plat reste juste, même téléphone vers le sol", () => {
  assert.ok(Math.abs(lacet(rotation(40, 80, 0, 0)) - THREE.MathUtils.degToRad(40)) < 1e-6);
  assert.ok(Math.abs(lacet(rotation(40, 4, 0, 0)) - THREE.MathUtils.degToRad(40)) < 1e-6);
});

test("l'angle de vue suit le rognage de la vidéo", () => {
  assert.ok(Math.abs(angleVertical({ l: 1080, h: 1920 }, { l: 390, h: 844 }) - 63) < 0.01); // rognée sur les côtés seulement
  assert.ok(angleVertical({ l: 1080, h: 1920 }, { l: 768, h: 1024 }) < 63); // rognée en haut et en bas
  assert.ok(Math.abs(angleVertical({ l: 1920, h: 1080 }, { l: 1920, h: 1080 }) - 38.03) < 0.1);
});
