import * as THREE from 'three';
import { makeEnvGradientTexture } from './TextureFactory';

/**
 * Pipeline grafica stile Mario Kart 8:
 * - environment map HDRI-like generata con PMREMGenerator (cielo azzurro + sole caldo)
 * - ACESFilmicToneMapping con esposizione 1.2
 * - luce ambiente e riflessi precalcolati senza bloom o ombre in tempo reale
 */

export function configureRenderer(renderer: THREE.WebGLRenderer): void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;
}

/** Crea la environment map PMREM con cielo azzurro, sole caldo e suolo verde. */
export function createEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyTex = makeEnvGradientTexture([
    [0.0, '#1e6fe8'],
    [0.28, '#4fa8ff'],
    [0.46, '#a8dcff'],
    [0.5, '#fff4d8'],
    [0.56, '#7fc86a'],
    [1.0, '#2f6a3a'],
  ]);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(60, 32, 24),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide }),
  );
  envScene.add(dome);
  // sole caldo molto luminoso (genera riflessi speculari netti sulle carrozzerie)
  const sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(8.0, 6.8, 4.1) });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(5.5, 20, 16), sunMat);
  sun.position.set(26, 34, 18);
  envScene.add(sun);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(10, 20, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.3, 0.85), transparent: true, opacity: 0.35 }),
  );
  glow.position.copy(sun.position);
  envScene.add(glow);
  // pannello luminoso laterale (luce di riempimento fredda)
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 24),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.75, 1.15), side: THREE.DoubleSide }),
  );
  fill.position.set(-30, 14, -24);
  fill.lookAt(0, 10, 0);
  envScene.add(fill);
  const env = pmrem.fromScene(envScene, 0.03, 0.1, 200).texture;
  envScene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  skyTex.dispose();
  pmrem.dispose();
  return env;
}


