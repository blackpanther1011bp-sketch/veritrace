// Découpe la personne dans l'image et l'éclaire comme la boutique : c'est ce qui la fait tenir dans le décor au lieu de
// paraître collée dessus. WebGL 1 (tous les navigateurs) ; le résultat est une image transparente, déjà retournée.
import type { Cadre } from "./geste";

const SOMMETS = `attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;

// 1. Contour : le masque est grossier. Chaque point prend l'avis de ses voisins de même couleur, puis se mélange au
//    contour de l'image d'avant (sinon les bords clignotent). Autour des mains, un doute profite à la main : ce sont
//    elles que l'on regarde, et le masque les perd facilement.
const CONTOUR = `precision mediump float;varying vec2 uv;uniform sampler2D image,masque,avant;uniform vec2 pas;uniform float memoire;uniform vec4 main0,main1;
float pres(vec4 z){return z.z>0.?1.-smoothstep(.75,1.15,length((uv-z.xy)*vec2(1.,z.w))/z.z):0.;}
void main(){vec3 c=texture2D(image,uv).rgb;float s=0.,t=0.;
for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 d=vec2(float(x),float(y));vec2 q=uv+d*pas;vec3 e=texture2D(image,q).rgb-c;
float w=exp(-dot(d,d)*.16-dot(e,e)*46.);s+=w*texture2D(masque,q).a;t+=w;}
float m=s/t;m+=smoothstep(.12,.4,m)*.3*max(pres(main0),pres(main1));float a=texture2D(avant,uv).r;float k=abs(m-a)>.35?.12:memoire;gl_FragColor=vec4(mix(m,a,k),0.,0.,1.);}`;

// Les textures gardent leur première ligne en haut : UNPACK_FLIP_Y est ignoré pour les ImageBitmap, donc selon le
// navigateur la personne aurait la tête en bas. C'est ici qu'on retourne, une fois pour toutes.
// 2. Lumière : un spot chaud venu du haut et un liseré où le mur déborde sur les bords. Elle éclaire, jamais elle
//    n'assombrit : la peau garde sa vraie couleur.
const LUMIERE = `precision mediump float;varying vec2 uv;uniform sampler2D image,contour;uniform vec4 coupe;uniform vec2 pas;
void main(){vec2 q=vec2(coupe.x+(1.-uv.x)*coupe.z,coupe.y+(1.-uv.y)*coupe.w);
if(q.x<0.||q.x>1.||q.y<0.||q.y>1.){gl_FragColor=vec4(0.);return;}
float m=texture2D(contour,q).r;float a=smoothstep(.5,.86,m);
float loin=0.;loin+=texture2D(contour,q+vec2(pas.x*7.,0.)).r;loin+=texture2D(contour,q-vec2(pas.x*7.,0.)).r;loin+=texture2D(contour,q+vec2(0.,pas.y*7.)).r;loin+=texture2D(contour,q-vec2(0.,pas.y*7.)).r;
float bord=clamp(1.-loin*.25,0.,1.)*a;
vec3 c=texture2D(image,q).rgb;float l=dot(c,vec3(.3,.59,.11));
c=mix(vec3(l),c,.97);
float spot=(1.-smoothstep(.12,.62,abs(uv.x-.5)))*smoothstep(.05,.8,uv.y);
c*=mix(vec3(1.,1.03,1.),vec3(1.24,1.19,1.1),spot);
c=pow(c,vec3(.93));
c+=bord*vec3(.34,.44,.33)*.5;
gl_FragColor=vec4(c*a,a);}`;

function programme(gl: WebGLRenderingContext, fragment: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, code] of [[gl.VERTEX_SHADER, SOMMETS], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, code);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "p");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "programme");
  return p;
}

/** Place d'une main dans l'image filmée (0 à 1) et rayon, en part de la largeur. */
export interface ZoneMain {
  x: number;
  y: number;
  r: number;
}

export class Detourage {
  readonly toile = document.createElement("canvas");
  private gl: WebGLRenderingContext;
  private contour: WebGLProgram;
  private lumiere: WebGLProgram;
  private image: WebGLTexture;
  private masque: WebGLTexture;
  private contours: { texture: WebGLTexture; tampon: WebGLFramebuffer }[] = [];
  private tour = 0;
  private taille = { l: 0, h: 0 };

  constructor(scene: Cadre) {
    this.toile.width = scene.l;
    this.toile.height = scene.h;
    const gl = this.toile.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error("WebGL indisponible");
    this.gl = gl;
    this.contour = programme(gl, CONTOUR);
    this.lumiere = programme(gl, LUMIERE);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.image = this.texture();
    this.masque = this.texture();
    for (let i = 0; i < 2; i++) this.contours.push({ texture: this.texture(), tampon: gl.createFramebuffer()! });
  }

  private texture(): WebGLTexture {
    const { gl } = this;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  }

  private dessiner(p: WebGLProgram, textures: Record<string, WebGLTexture>, nombres: Record<string, number[]>) {
    const { gl } = this;
    gl.useProgram(p);
    Object.entries(textures).forEach(([nom, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(gl.getUniformLocation(p, nom), i);
    });
    for (const [nom, v] of Object.entries(nombres)) {
      const u = gl.getUniformLocation(p, nom);
      if (v.length === 1) gl.uniform1f(u, v[0]);
      else if (v.length === 2) gl.uniform2f(u, v[0], v[1]);
      else gl.uniform4f(u, v[0], v[1], v[2], v[3]);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** `image` et `masque` viennent de la même prise : la découpe ne traîne jamais derrière la personne. */
  poser(image: TexImageSource, masque: TexImageSource, cadre: Cadre, mains: ZoneMain[] = []) {
    const { gl } = this;
    const zone = (m?: ZoneMain) => (m ? [m.x, m.y, m.r, cadre.h / cadre.l] : [0, 0, 0, 1]);
    const petit = { l: Math.round(cadre.l / 2), h: Math.round(cadre.h / 2) };
    for (const [t, source] of [[this.image, image], [this.masque, masque]] as const) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
    if (petit.l !== this.taille.l || petit.h !== this.taille.h) {
      this.taille = petit;
      for (const c of this.contours) {
        gl.bindTexture(gl.TEXTURE_2D, c.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, petit.l, petit.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, c.tampon);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c.texture, 0);
      }
    }
    const [avant, apres] = [this.contours[this.tour], this.contours[(this.tour = 1 - this.tour)]];
    gl.bindFramebuffer(gl.FRAMEBUFFER, apres.tampon);
    gl.viewport(0, 0, petit.l, petit.h);
    this.dessiner(this.contour, { image: this.image, masque: this.masque, avant: avant.texture }, { pas: [2.2 / petit.l, 2.2 / petit.h], memoire: [0.45],
      main0: zone(mains[0]), main1: zone(mains[1]) });

    const { width: L, height: H } = this.toile;
    const k = Math.max(L / cadre.l, H / cadre.h);
    const [w, h] = [L / (cadre.l * k), H / (cadre.h * k)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, L, H);
    this.dessiner(this.lumiere, { image: this.image, contour: apres.texture }, { coupe: [(1 - w) / 2, (1 - h) / 2, w, h], pas: [1 / petit.l, 1 / petit.h] });
  }

  vider() {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  fermer() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
