// L'écran du guide : une vitre de lumière qui flotte dans la pièce, sans pied ni cadre. Elle sent la main qui s'approche, et
// chaque contact y fait une onde. Le texte est clair sur une vitre sombre : il se lit devant n'importe quel mur.
import * as THREE from "three";
import { ECRAN } from "./plateau";

export const LUEUR = "#3ddc97";
const CLAIR = "#effff8";
export const NUIT = "#06231a";
const POLICE = '"IBM Plex Sans", sans-serif';
/** points de dessin par mètre */
export const FIN = 600;

export function toile(l: number, h: number, dessiner: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const e = document.createElement("canvas");
  [e.width, e.height] = [Math.round(l), Math.round(h)];
  dessiner(e.getContext("2d")!);
  const x = new THREE.CanvasTexture(e);
  x.colorSpace = THREE.SRGBColorSpace;
  x.anisotropy = 4;
  return x;
}
export const plaque = (x: THREE.Texture, l: number, h: number) => new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ map: x, transparent: true, toneMapped: false, depthWrite: false }));

/** Écrit en mètres, origine en bas à gauche ; le texte rétrécit s'il dépasse `large`. */
export interface Crayon {
  c: CanvasRenderingContext2D;
  texte: (t: string, x: number, y: number, taille: number, o?: { gras?: number; couleur?: string; cale?: CanvasTextAlign; large?: number }) => void;
  bloc: (x: number, y: number, l: number, h: number, rayon: number, couleur: string, trait?: string) => void;
}
/** Une feuille transparente de `l` sur `h` mètres. */
export function feuille(l: number, h: number, dessiner: (k: Crayon) => void): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const m = plaque(
    toile(l * FIN, h * FIN, (c) =>
      dessiner({
        c,
        texte: (t, x, y, taille, { gras = 600, couleur = CLAIR, cale = "left", large = l - 0.04 } = {}) => {
          c.textAlign = cale;
          c.fillStyle = couleur;
          c.font = `${gras} ${taille * FIN}px ${POLICE}`;
          const trop = (large * FIN) / c.measureText(t).width;
          if (trop < 1) c.font = `${gras} ${Math.floor(taille * FIN * trop)}px ${POLICE}`;
          c.fillText(t, x * FIN, (h - y) * FIN);
        },
        bloc: (x, y, large, haut, rayon, couleur, trait) => {
          c.fillStyle = couleur;
          c.beginPath();
          c.roundRect(x * FIN, (h - y - haut) * FIN, large * FIN, haut * FIN, rayon * FIN);
          c.fill();
          if (!trait) return;
          c.strokeStyle = trait;
          c.lineWidth = 0.008 * FIN;
          c.stroke();
        },
      }),
    ),
    l,
    h,
  );
  m.renderOrder = 3;
  return m;
}
/** La largeur de ce texte, en mètres. */
export function mesurer({ c }: Crayon, t: string, taille: number, gras = 600): number {
  c.font = `${gras} ${taille * FIN}px ${POLICE}`;
  return c.measureText(t).width / FIN;
}
/** Un texte en lignes de `large` mètres ; au-delà de `max` lignes, la dernière garde tout (elle sera écrite plus petit). */
export function couper(k: Crayon, texte: string, taille: number, large: number, max: number): string[] {
  const lignes: string[] = [];
  for (const mot of texte.split(" ")) {
    const suite = lignes.length ? `${lignes[lignes.length - 1]} ${mot}` : mot;
    // un signe seul (« », %, :) reste avec le mot d'avant
    if (lignes.length && (lignes.length === max || mot.length < 2 || mesurer(k, suite, taille, 700) <= large)) lignes[lignes.length - 1] = suite;
    else lignes.push(mot);
  }
  return lignes;
}
/** Un mot suspendu dans l'air, sur sa petite vitre. */
export const vignette = (l: number, h: number, lignes: [string, number, number, number][]) =>
  feuille(l, h, (k) => {
    k.bloc(0.006, 0.006, l - 0.012, h - 0.012, 0.05, "rgba(6,35,26,.86)", "rgba(61,220,151,.75)");
    for (const [t, y, taille, gras] of lignes) k.texte(t, l / 2, y, taille, { gras, cale: "center", large: l - 0.06 });
  });

const arrondi = (l: number, h: number, r: number, F: new () => THREE.Path = THREE.Shape) => {
  const s = new F();
  const [x, y] = [-l / 2, -h / 2];
  s.moveTo(x + r, y).lineTo(x + l - r, y).quadraticCurveTo(x + l, y, x + l, y + r).lineTo(x + l, y + h - r).quadraticCurveTo(x + l, y + h, x + l - r, y + h).lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  return s;
};
/** Un cadre fin, pour entourer la note sur son échelle. */
export function cadre(l: number, h: number, trait: number): THREE.Mesh {
  const s = arrondi(l, h, 0.03) as THREE.Shape;
  s.holes.push(arrondi(l - 2 * trait, h - 2 * trait, 0.018, THREE.Path));
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: CLAIR, toneMapped: false }));
}

/** la lumière déborde un peu de la vitre */
const BORD = 0.14;
/** ce qui est écrit flotte à cette distance devant la vitre */
export const FACE = 0.03;
const ONDES = 4;

export class Vitre {
  readonly groupe = new THREE.Group();
  /** les pages glissent ici */
  readonly pages = new THREE.Group();
  /** de 0 (fermée) à 1 (ouverte) */
  t = 0;
  readonly zone: THREE.Mesh;
  private matiere: THREE.ShaderMaterial;
  private sol: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** la lumière qu'elle donne, de 0 à 1 */
  eclat = 0;
  private ondes = Array.from({ length: ONDES }, () => new THREE.Vector3(0, 0, 9));
  private tour = 0;

  constructor(readonly l: number) {
    const { bas, haut } = ECRAN;
    this.matiere = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { taille: { value: new THREE.Vector2(l, haut) }, ouvert: { value: 0 }, temps: { value: 0 }, doigt: { value: new THREE.Vector3() }, ondes: { value: this.ondes } },
      vertexShader: `uniform vec2 taille;varying vec2 p;void main(){p=(uv-.5)*(taille+${(2 * BORD).toFixed(2)});gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `precision highp float;
        uniform vec2 taille;uniform float ouvert,temps;uniform vec3 doigt;uniform vec3 ondes[${ONDES}];varying vec2 p;
        float boite(vec2 q,vec2 b,float r){vec2 d=abs(q)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
        void main(){
          // un trait de lumière s'allonge, puis la vitre s'ouvre de bas en haut
          float large=smoothstep(0.,.35,ouvert),haut=mix(.004,1.,smoothstep(.28,1.,ouvert));
          vec2 b=taille*.5*vec2(large,haut);
          vec2 q=p+vec2(0.,taille.y*.5-b.y);
          float d=boite(q,b,min(.06,min(b.x,b.y)));
          float dedans=smoothstep(.002,-.002,d);
          float y=p.y/taille.y+.5;
          vec3 lueur=vec3(.24,.863,.592),clair=vec3(.82,1.,.93);
          vec3 fond=mix(vec3(.012,.085,.066),vec3(.03,.2,.15),y);
          float a=dedans*mix(.86,.76,y);
          vec3 c=fond;
          // un reflet traverse lentement la vitre
          float s=fract(temps*.07)*3.2-1.1;
          float e=(p.x/taille.x+y*.35-s)*5.;
          c+=clair*.07*exp(-e*e);
          // un semis de points : ils s'allument près de la main et au passage des ondes
          vec2 m=fract(p/.045)-.5;
          float point=smoothstep(.13,.07,length(m));
          float eveil=.05;
          if(doigt.z>.01)eveil+=doigt.z*.95*exp(-dot(p-doigt.xy,p-doigt.xy)/.022);
          float anneau=0.;
          for(int i=0;i<${ONDES};i++){
            float t=ondes[i].z;
            // éteinte : rien à calculer
            if(t>=1.1)continue;
            float r=distance(p,ondes[i].xy),force=1.-t/1.1;
            anneau+=force*(smoothstep(.016,0.,abs(r-t*.5))+.55*smoothstep(.01,0.,abs(r-t*.3)));
            eveil+=force*.8*smoothstep(.1,0.,abs(r-t*.5));
          }
          c+=lueur*point*min(1.,eveil)+clair*anneau*.9;
          a=max(a,dedans*min(1.,point*eveil*.8+anneau));
          // l'arête : un filet net, et un halo qui déborde
          float filet=smoothstep(.006,.001,abs(d)),halo=exp(-max(d,0.)*26.)*(1.-dedans)*.42+dedans*exp(d*34.)*.4;
          c=mix(c,lueur,clamp(halo*1.4,0.,1.));c=mix(c,clair,filet);
          a=clamp(max(a,max(filet,halo)),0.,1.)*smoothstep(0.,.08,ouvert);
          gl_FragColor=vec4(c,a);
        }`,
    });
    const verre = new THREE.Mesh(new THREE.PlaneGeometry(l + 2 * BORD, haut + 2 * BORD), this.matiere);
    verre.position.y = bas + haut / 2;
    verre.renderOrder = 1;
    this.zone = new THREE.Mesh(new THREE.PlaneGeometry(l, haut), new THREE.MeshBasicMaterial({ visible: false }));
    this.zone.position.set(0, bas + haut / 2, 0.01);
    // rien ne la porte : sa lumière tombe sur le sol
    this.sol = plaque(toile(256, 128, (c) => {
      c.scale(1, 0.5);
      const d = c.createRadialGradient(128, 128, 4, 128, 128, 128);
      d.addColorStop(0, "rgba(61,220,151,.55)");
      d.addColorStop(0.5, "rgba(61,220,151,.18)");
      d.addColorStop(1, "rgba(61,220,151,0)");
      c.fillStyle = d;
      c.fillRect(0, 0, 256, 256);
    }), l * 1.5, 0.8);
    this.sol.rotation.x = -Math.PI / 2;
    this.sol.position.set(0, 0.008, 0.06);
    this.groupe.add(verre, this.zone, this.sol, this.pages);
  }
  /** Un contact, dans le repère de la vitre : une onde part de là. */
  toucher(x: number, y: number) {
    this.ondes[(this.tour = (this.tour + 1) % ONDES)].set(x, y - ECRAN.bas - ECRAN.haut / 2, 0);
  }
  /** La main s'approche : les points s'allument sous elle. */
  sentir(x: number, y: number, force: number) {
    (this.matiere.uniforms.doigt.value as THREE.Vector3).set(x, y - ECRAN.bas - ECRAN.haut / 2, force);
  }
  avancer(dt: number, temps: number, ouverte: boolean) {
    this.t = THREE.MathUtils.clamp(this.t + (ouverte ? dt / 0.95 : -dt / 0.45), 0, 1);
    for (const o of this.ondes) o.z += dt;
    const u = this.matiere.uniforms;
    u.ouvert.value = this.t;
    u.temps.value = temps;
    this.sol.material.opacity = this.eclat = this.t * (0.94 + 0.06 * Math.sin(temps * 2.1));
    // elle flotte
    this.groupe.position.y = 0.012 * Math.sin(temps * 0.9);
  }
}
