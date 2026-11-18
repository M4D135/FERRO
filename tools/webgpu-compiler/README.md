# Compilation des shaders FERRO

`python3 tools/webgpu-shaders.py` extrait les six programmes de rendu de `src/ferro/renderer.js` et les convertit en WGSL. Le résultat embarqué est `src/ferro/webgpu-shaders.js`. Les programmes de foule issus des profils hôtes sont conservés. `--only world,depth` régénère uniquement les deux programmes touchés sans supprimer les autres entrées du manifeste.

Le compilateur Rust emploie **Naga 30.0.1**, avec ses dépendances fixées par `Cargo.lock`. La première génération construit l’outil avec `cargo build --release --locked` ; la préparation des dépendances peut nécessiter le réseau. Les générations suivantes sont locales. Les intermédiaires résident dans `build/webgpu-shaders`, le compilateur dans `build/webgpu-compiler-target`. `NODE`, `CARGO`, `FERRO_SHADER_WORK` et `FERRO_WEBGPU_COMPILER` permettent de préciser leurs chemins.

Les shaders GLSL restent la source canonique. La conversion conserve leurs formules et applique les différences d’API : uniformes alignés, textures et samplers séparés, profondeur de clip, orientation des textures de rendu. Chaque programme porte le SHA256 du GLSL d’origine. La conversion et le WGSL produit sont validés par Naga.

`python3 tests/ferro/materials-webgpu.py` tente la compilation et le rendu sur l’adaptateur WebGPU de Chromium. `python3 tests/ferro/renderer-local-wind-egl.py --output rapport.json` exécute les shaders GLSL couleur et profondeur par transform feedback avec EGL/Mesa. Ces essais qualifient des aspects différents ; une compilation WGSL ne prouve pas une exécution WebGPU, et un GPU logiciel ne mesure pas les performances d’un GPU matériel.

Naga provient de [gfx-rs/wgpu](https://github.com/gfx-rs/wgpu/tree/trunk/naga), sous MIT ou Apache-2.0. Le compilateur reste un outil de développement ; le runtime et le build de distribution n’exigent ni Rust, ni réseau, ni compilateur de shaders. Aucun asset visuel ou sonore n’est importé.
