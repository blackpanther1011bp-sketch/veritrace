import assert from "node:assert/strict";
import { test } from "node:test";
import { laquelle } from "./timbre.ts";

const v = (name: string, lang = "fr-FR", voiceURI = name) => ({ name, lang, voiceURI });
// ce que Safari propose sur un iPhone : les voix métalliques passent avant les autres, par ordre alphabétique
const IPHONE = [v("Eddy", "fr-FR", "com.apple.eloquence.fr-FR.Eddy"), v("Jacques", "fr-FR", "com.apple.eloquence.fr-FR.Jacques"), v("Sandy", "fr-FR", "com.apple.eloquence.fr-FR.Sandy"), v("Thomas", "fr-FR", "com.apple.voice.compact.fr-FR.Thomas"), v("Amélie", "fr-CA", "com.apple.voice.compact.fr-CA.Amelie"), v("Samantha", "en-US")];
const EDGE = [v("Microsoft Denise Online (Natural) - French (France)"), v("Microsoft Henri Online (Natural) - French (France)"), v("Microsoft Hortense - French (France)"), v("Microsoft Paul - French (France)"), v("Microsoft Sylvie Online (Natural) - French (Canada)", "fr-CA")];

test("sur iPhone : une vraie voix, jamais une voix métallique", () => {
  assert.deepEqual(laquelle(IPHONE, "homme"), { voix: IPHONE[3], accord: true });
  assert.deepEqual(laquelle(IPHONE, "femme"), { voix: IPHONE[4], accord: true });
});
test("sur ordinateur : la voix la plus naturelle, d'homme ou de femme", () => {
  assert.match(laquelle(EDGE, "homme")!.voix.name, /Henri/);
  assert.match(laquelle(EDGE, "femme")!.voix.name, /Denise/);
});
test("une voix améliorée, si on l'a téléchargée, passe devant", () => {
  const plus = v("Thomas (Enhanced)", "fr-FR", "com.apple.voice.enhanced.fr-FR.Thomas");
  assert.equal(laquelle([...IPHONE, plus], "homme")!.voix, plus);
});
test("une seule voix d'homme : elle la prend, et on le sait ; aucune voix française : silence", () => {
  assert.deepEqual(laquelle([IPHONE[3]], "femme"), { voix: IPHONE[3], accord: false });
  assert.deepEqual(laquelle([v("Google français")], "femme"), { voix: v("Google français"), accord: true });
  assert.equal(laquelle([IPHONE[5]], "homme"), null);
});
