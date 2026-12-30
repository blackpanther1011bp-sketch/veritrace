// Découpe la personne dans l'image et l'éclaire comme la boutique : c'est ce qui la fait tenir dans le décor au lieu de
// paraître collée dessus. WebGL 1 (tous les navigateurs) ; le résultat est une image transparente, déjà retournée.
import type { Cadre, Pt } from "./geste";

const SOMMETS = `attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;

// 1. Contour : le masque est grossier. Chaque point prend l'avis de ses voisins de même couleur ; `releve` éclaircit l'image
//    pour cette comparaison, sinon tout se ressemble quand il fait sombre.
//    Les mains, que le masque perd facilement, sont rattrapées par leur squelette (`doigts` : en vert les doigts et la paume, en
//    rouge les alentours des doigts) : sur un doigt, on garde ce qui a la couleur de la main ; à côté, une autre couleur (le fond
//    entre les doigts) s'enlève.
//    Puis chaque point est décidé, dedans ou dehors : un bras gardé à moitié devenait transparent et se perdait dans le décor.
//    Un point déjà gardé l'est encore quand le masque hésite ; un point du fond doit être franchement sûr pour entrer.
const CONTOUR = `precision mediump float;varying vec2 uv;uniform sampler2D image,masque,avant,doigts;uniform vec2 pas;uniform float memoire,releve;uniform vec4 main0,main1;
vec3 vue(vec2 q){return min(texture2D(image,q).rgb*releve,1.);}
float pres(vec4 z){return z.z>0.?1.-smoothstep(1.,1.5,length((uv-z.xy)*vec2(1.,z.w))/z.z):0.;}
float pareil(vec3 a,vec3 b){vec3 e=a/(a.r+a.g+a.b+.06)-b/(b.r+b.g+b.b+.06);float l=dot(a-b,vec3(.33));return exp(-dot(e,e)*55.-l*l*1.6);}
vec3 large(vec2 q){vec2 g=pas*2.;return (vue(q)+vue(q+g)+vue(q-g)+vue(q+vec2(g.x,-g.y))+vue(q-vec2(g.x,-g.y)))*.2;}
void main(){vec3 c=vue(uv),n=vec3(0.);float s=0.,t=0.;
for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 d=vec2(float(x),float(y));vec2 q=uv+d*pas;vec3 v=vue(q),e=v-c;
float w=exp(-dot(d,d)*.16-dot(e,e)*12.);n+=w*v;s+=w*texture2D(masque,q).a;t+=w;}
float m=s/t;vec2 h=texture2D(doigts,uv).rg;
if(h.r>0.){float k=0.;for(int i=0;i<2;i++){vec4 z=i==0?main0:main1;float g=pres(z);if(g>0.)k=max(k,g*pareil(n/t,large(z.xy)));}
m+=h.r*(1.-h.g)*(smoothstep(.6,.85,k)*.3*smoothstep(.08,.35,m)-smoothstep(.62,.35,k)*.75);m=max(m,h.g*.85*smoothstep(.12,.4,k));}
float a=texture2D(avant,uv).r;float seuil=mix(.5,.3,smoothstep(.4,.8,a));m=smoothstep(seuil-.18,seuil+.18,m);
gl_FragColor=vec4(mix(m,a,abs(m-a)>.6?.12:memoire),0.,0.,1.);}`;

// Les textures gardent leur première ligne en haut : UNPACK_FLIP_Y est ignoré pour les ImageBitmap, donc selon le
// navigateur la personne aurait la tête en bas. C'est ici qu'on retourne, une fois pour toutes.
// 2. Lumière. Le bord est lissé, sinon il fait des marches d'escalier. Puis trois soins : les bords reprennent la couleur de l'intérieur (une fenêtre derrière la personne laissait un
//    halo clair autour d'elle) ; l'image est rendue plus nette ; `gain` relève les ombres en cas de contre-jour, sans
//    brûler les blancs. Sans contre-jour, gain vaut 1 et la peau garde sa vraie couleur.
const LUMIERE = `precision mediump float;varying vec2 uv;uniform sampler2D image,contour;uniform vec4 coupe;uniform vec2 pas,point;uniform float gain;
float bord(vec2 q){float s=texture2D(contour,q).r*.2;for(int i=0;i<8;i++){float t=float(i)*.7854;s+=texture2D(contour,q+vec2(cos(t),sin(t))*pas*(mod(float(i),2.)<.5?1.4:2.6)).r*.1;}return s;}
void main(){vec2 q=vec2(coupe.x+(1.-uv.x)*coupe.z,coupe.y+(1.-uv.y)*coupe.w);
if(q.x<0.||q.x>1.||q.y<0.||q.y>1.){gl_FragColor=vec4(0.);return;}
float m=bord(q);float a=smoothstep(.32,.78,m);
vec2 g=vec2(texture2D(contour,q+vec2(pas.x*2.5,0.)).r-texture2D(contour,q-vec2(pas.x*2.5,0.)).r,texture2D(contour,q+vec2(0.,pas.y*2.5)).r-texture2D(contour,q-vec2(0.,pas.y*2.5)).r);
float f=length(g);vec2 dedans=f>.02?g/f*pas*4.5*(1.-smoothstep(.72,.985,m)):vec2(0.);
vec2 z=q+dedans;vec3 c=texture2D(image,z).rgb;
vec3 v=(texture2D(image,z+vec2(point.x,0.)).rgb+texture2D(image,z-vec2(point.x,0.)).rgb+texture2D(image,z+vec2(0.,point.y)).rgb+texture2D(image,z-vec2(0.,point.y)).rgb)*.25;
c=clamp(c+(c-v)*.6,0.,1.);
c=pow(c,vec3(mix(1.,.8,clamp((gain-1.)/1.9,0.,1.))));c=c*gain/(1.+(gain-1.)*c);
float spot=(1.-smoothstep(.1,.6,abs(uv.x-.5)))*smoothstep(.05,.8,uv.y);
c*=mix(vec3(1.),vec3(1.14,1.1,1.03),spot);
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

const DOIGTS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const PAUME = [0, 1, 5, 9, 13, 17];

/** Les 21 points d'une main dans l'image filmée (0 à 1). */
export type MainFilmee = Pt[];

export class Detourage {
  readonly toile = document.createElement("canvas");
  private gl: WebGLRenderingContext;
  private contour: WebGLProgram;
  private lumiere: WebGLProgram;
  private image: WebGLTexture;
  private masque: WebGLTexture;
  private doigts: WebGLTexture;
  private squelette = document.createElement("canvas").getContext("2d")!;
  private contours: { texture: WebGLTexture; tampon: WebGLFramebuffer }[] = [];
  private tour = 0;
  private taille = { l: 0, h: 0 };

  /** `taille` : en points réels de l'écran */
  constructor(taille: Cadre) {
    this.toile.width = taille.l;
    this.toile.height = taille.h;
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
    this.doigts = this.texture();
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

  private charger(t: WebGLTexture, source: TexImageSource) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  /** L'image filmée, prise au moment où l'analyse commence : la découpe ne traîne jamais derrière la personne. */
  prendre(image: TexImageSource) {
    this.charger(this.image, image);
  }

  /** Dessine les mains telles que le suivi les voit : la paume et les doigts en vert, les alentours des doigts en rouge. */
  private dessinerMains(mains: MainFilmee[], cadre: Cadre) {
    const { squelette: c } = this;
    const [l, h] = [320, Math.round((320 * cadre.h) / cadre.l)];
    if (c.canvas.width !== l || c.canvas.height !== h) [c.canvas.width, c.canvas.height] = [l, h];
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "#000";
    c.fillRect(0, 0, l, h);
    c.globalCompositeOperation = "lighter";
    c.lineCap = c.lineJoin = "round";
    for (const m of mains) {
      const t = Math.hypot((m[9].x - m[0].x) * l, (m[9].y - m[0].y) * h, 0.5 * Math.hypot((m[17].x - m[5].x) * l, (m[17].y - m[5].y) * h));
      const chemin = new Path2D();
      const suivre = (trait: Path2D, points: number[]) => points.forEach((i, n) => trait[n ? "lineTo" : "moveTo"](m[i].x * l, m[i].y * h));
      suivre(chemin, PAUME);
      chemin.closePath();
      const paume = new Path2D(chemin);
      const doigts = new Path2D();
      for (const d of DOIGTS) suivre(doigts, d);
      chemin.addPath(doigts);
      for (const [couleur, epaisseur, trait] of [["#f00", 0.7, doigts], ["#080", 0.17, chemin], ["#080", 0.1, chemin]] as const) {
        c.fillStyle = c.strokeStyle = couleur;
        c.lineWidth = t * epaisseur;
        if (trait === chemin) c.fill(paume);
        c.stroke(trait);
      }
    }
    this.charger(this.doigts, c.canvas);
  }

  /** `releve` : ce qu'il faut pour bien voir la personne (analyse) ; `gain` : ce que l'on montre. */
  poser(masque: TexImageSource, cadre: Cadre, mains: MainFilmee[] = [], gain = 1, releve = 1) {
    const { gl } = this;
    const forme = cadre.h / cadre.l;
    const zone = (m?: MainFilmee) => (m ? [m[9].x, m[9].y, 2 * Math.hypot(m[9].x - m[0].x, (m[9].y - m[0].y) * forme), forme] : [0, 0, 0, 1]);
    const petit = { l: Math.round(cadre.l / 2), h: Math.round(cadre.h / 2) };
    this.charger(this.masque, masque);
    this.dessinerMains(mains, cadre);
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
    this.dessiner(this.contour, { image: this.image, masque: this.masque, avant: avant.texture, doigts: this.doigts }, { pas: [2.2 / petit.l, 2.2 / petit.h], memoire: [0.45], releve: [releve],
      main0: zone(mains[0]), main1: zone(mains[1]) });

    const { width: L, height: H } = this.toile;
    const k = Math.max(L / cadre.l, H / cadre.h);
    const [w, h] = [L / (cadre.l * k), H / (cadre.h * k)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, L, H);
    this.dessiner(this.lumiere, { image: this.image, contour: apres.texture }, { coupe: [(1 - w) / 2, (1 - h) / 2, w, h], pas: [1 / petit.l, 1 / petit.h], point: [1.3 / cadre.l, 1.3 / cadre.h], gain: [gain] });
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
