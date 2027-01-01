// Tout le CO₂ rejeté par un vêtement, réuni dans une boule à sa vraie taille : de la fumée, son poids, et sa largeur au sol.
import * as THREE from "three";
import { feuille, plaque, toile, vignette } from "./ecran";

export interface Boule {
  objet: THREE.Group;
  boule: THREE.Mesh;
  ombre: THREE.Mesh;
  mot: THREE.Mesh;
  regle: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  temps: { value: number };
}
/** `loin` : l'échelle des mots, pour les lire de loin ; `milieu` : où les placer quand la boule sort de l'image. */
export function construireBoule(kg: number, r: number, loin: number, milieu: number): Boule {
  const objet = new THREE.Group();
  const temps = { value: 0 };
  const m = new THREE.MeshStandardMaterial({ color: 0x6b6252, roughness: 0.6, transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.temps = temps;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLieu;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLieu=position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float temps;varying vec3 vLieu;
        float volute(vec3 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*(sin(p.x+sin(p.y*1.3+temps*.35))*sin(p.y*1.1-temps*.2+p.z)*.5+.5);p=p.yzx*1.9+vec3(1.7,3.1,temps*.12);a*=.5;}return v;}`)
      // dense au bord, plus claire au milieu, avec des volutes qui tournent lentement
      .replace("#include <opaque_fragment>", `float bord=pow(1.-abs(dot(normalize(vViewPosition),normal)),1.7);float fumee=volute(normalize(vLieu)*3.2);
        diffuseColor.a=clamp(.24+.62*fumee*fumee+.5*bord,0.,.9);diffuseColor.rgb*=.75+.5*fumee;
        #include <opaque_fragment>`);
  };
  const boule = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), m);
  const ombre = plaque(toile(128, 128, (c) => {
    const d = c.createRadialGradient(64, 64, 2, 64, 64, 64);
    d.addColorStop(0, "rgba(0,0,0,.55)");
    d.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = d;
    c.fillRect(0, 0, 128, 128);
  }), 1.9, 1.9);
  ombre.rotation.x = -Math.PI / 2;
  const mot = vignette(0.74, 0.32, [[`${kg.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg`, 0.16, 0.125, 700], ["de CO₂ rejetés", 0.06, 0.078, 600]]);
  mot.renderOrder = 5;
  const regle = feuille(2 * r, 0.2 * loin, (k) => {
    const trait = 0.014 * loin;
    k.bloc(0, 0.155 * loin, 2 * r, trait, trait / 2, "#fff");
    for (const bout of [0, 2 * r - trait]) k.bloc(bout, 0.12 * loin, trait, 0.08 * loin, trait / 2, "#fff");
    const t = `${(Math.round(r * 20) / 10).toLocaleString("fr-FR", { minimumFractionDigits: 1 })} m`;
    const large = Math.min(0.3 * loin, r);
    k.bloc(r + milieu - large / 2, 0, large, 0.125 * loin, 0.04 * loin, "rgba(6,35,26,.9)");
    k.texte(t, r + milieu, 0.032 * loin, 0.09 * loin, { gras: 700, cale: "center", large: large - 0.04 });
  });
  regle.material.depthTest = false;
  objet.add(ombre, boule, mot, regle);
  return { objet, boule, ombre, mot, regle, temps };
}
