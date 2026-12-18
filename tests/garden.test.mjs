// Node 22.15+ can load the same Three.js modules as the browser without an npm copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as T from '../vendor/three.module.js';
import { createHouseSurface } from '../house-surface.js';
import { QUADRO } from '../quadro-profile.js';

const imports = {three: 'three.module.js', 'three/addons/utils/BufferGeometryUtils.js': 'utils/BufferGeometryUtils.js'};
registerHooks({resolve(id, context, next) {
  if (!Object.hasOwn(imports, id)) return next(id, context);
  return {url: new URL('../vendor/' + imports[id], import.meta.url).href, shortCircuit: true};
}});
const { createGarden, createMeadow } = await import('../planting.js');
const { createGardenBeds } = await import('../garden-beds.js');
const { fitHouseShadows, overheadView, perspectiveView } = await import('../scene-quality.js');
const plan = JSON.parse(readFileSync(new URL('../assets/test-house-layout.json', import.meta.url)));
const paving = createHouseSurface(plan.pavingTriangles);

test('the meadow, tree and flowers stay together when the kerb changes', () => {
  const meadow = createMeadow();
  const { meadowGroup } = createGardenBeds();
  meadow.group.add(meadowGroup);
  assert.ok(meadow.group.getObjectByName('Meadow blades').receiveShadow);
  const tree = meadow.group.getObjectByName('Meadow tree');
  assert.ok(tree && meadowGroup.children.length);
  const base = new T.Vector3(), matrix = new T.Matrix4();
  for (const mesh of meadowGroup.children) {
    assert.ok(mesh.castShadow && mesh.receiveShadow);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      base.setFromMatrixPosition(matrix);
      assert.ok(!paving.contains(base.x, base.z), mesh.name);
    }
  }
  for (const kerb of Object.values(QUADRO)) {
    meadow.group.position.y = kerb.height - (kerb.embedment ?? .14) - .015;
    meadow.fitKerb(kerb.depth);
    assert.equal(tree.getWorldPosition(base).y, meadow.group.position.y);
    assert.equal(meadowGroup.getWorldPosition(base).y, meadow.group.position.y);
  }
});

function afternoonSun() {
  const sun = new T.Vector3(-12, 0, 14).normalize().multiplyScalar(Math.cos(Math.PI / 6));
  sun.y = .5;
  return sun;
}

test('new crowns leave the central area of the overhead product view in sun', () => {
  const garden = createGarden(), sun = afternoonSun();
  garden.add(createMeadow().group);
  garden.updateMatrixWorld(true);
  const matrix = new T.Matrix4(), ground = new T.Vector3();
  const [x, y, z] = plan.presets.overhead.target;
  for (const name of ['Driveway trees', 'Meadow tree', 'Tall garden tree']) {
    const leaves = garden.getObjectByName(name).children.find(mesh => mesh.isInstancedMesh);
    for (let i = 0; i < leaves.count; i++) {
      leaves.getMatrixAt(i, matrix);
      ground.setFromMatrixPosition(matrix).applyMatrix4(leaves.matrixWorld);
      ground.addScaledVector(sun, (y - ground.y) / sun.y);
      assert.ok(Math.abs(ground.x - x) > 1.65 || Math.abs(ground.z - z) > 1.3, name);
    }
  }
});

test('trees cast repeatable sun shadows with no clipping at the kerb', () => {
  const trees = () => createGarden().getObjectByName('Driveway trees');
  const leaves = trees().children.find(mesh => mesh.isInstancedMesh);
  assert.ok(leaves.castShadow);
  assert.deepEqual(leaves.instanceMatrix.array, trees().children.find(mesh => mesh.isInstancedMesh).instanceMatrix.array);
  const sun = afternoonSun();
  const light = new T.DirectionalLight();
  light.target.position.set(6, 0, 0);
  light.position.copy(light.target.position).addScaledVector(sun, 36);
  const matrix = new T.Matrix4(), leaf = new T.Vector3(), ground = new T.Vector3();
  for (const mode of ['perspective', 'kerb']) {
    fitHouseShadows(light, mode);
    let count = 0;
    for (let i = 0; i < leaves.count; i++) {
      leaves.getMatrixAt(i, matrix);
      leaf.setFromMatrixPosition(matrix);
      ground.copy(leaf).addScaledVector(sun, (.06 - leaf.y) / sun.y);
      if (ground.x < 7 || ground.x > 15 || ground.z < 1 || ground.z > 10) continue;
      const p = leaf.project(light.shadow.camera);
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 1, mode);
      count++;
    }
    assert.ok(count > 0, mode);
  }
});

test('the overview frames the comparison area from portrait to ultra-wide', () => {
  const [x, y, z] = plan.presets.overhead.target;
  const sizes = [[320,600], [390,655], [768,924], [744,830], [820,987], [1024,708],
    [920,660], [1080,840], [1560,1020], [1920,1080], [2560,1080], [3840,1080]];
  for (const [width, height] of sizes) {
    const aspect = width / height, { target, offset, fov } = perspectiveView(aspect);
    const camera = new T.PerspectiveCamera(fov, aspect, .025, 250);
    camera.position.copy(offset).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    for (const dx of [-1.65, 1.65]) for (const dz of [-1.3, 1.3]) {
      const p = new T.Vector3(x + dx, y, z + dz).project(camera);
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1, width + '×' + height);
    }
    // The open rear edge of the grass island must not appear in the lower left.
    for (let i = 0; i <= 100; i++) {
      const p = new T.Vector3(4.79 + 4.01 * i / 100, 0, 10.07).project(camera);
      assert.ok(p.x < -1 || p.y < -1, width + '×' + height);
    }
  }
});

test('overhead frames planting and paths alongside the drive across screen shapes', () => {
  for (const aspect of [.4, .46, .53, .6, .84, 1, 1.3, 1.45, 1.58, 1720/1038, 1.8, 2.4, 2.9, 3.56]) {
    const { target, offset, fov } = overheadView(aspect);
    const camera = new T.PerspectiveCamera(fov, aspect, .025, 250);
    camera.position.copy(offset).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const project = (x, z) => new T.Vector3(x, .06, z).project(camera);
    // The projected length of a 300 mm unit must remain legible alongside the bed.
    const unitWidth = Math.abs(project(10.8, 3.3).x - project(10.5, 3.3).x) / 2;
    assert.ok(unitWidth > .024, 'drive zoom at ' + aspect);
    if (aspect >= .53 && aspect <= 1.65) {
      assert.ok(unitWidth * aspect > .036, 'drive zoom relative to height at ' + aspect);
    }
    const landmarks = [['drive', 10.5, 3.3], ['bed', 7.35, 3.4], ['connector', 8, 1.3]];
    if (aspect >= 1.3) landmarks.push(['side path', 3.3, 3.6]);
    for (const [name, x, z] of landmarks) {
      assert.equal(paving.contains(x, z), name !== 'bed');
      const p = project(x, z);
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < .95 && Math.abs(p.z) < 1, name + ' at ' + aspect);
    }
    // Hide the unfinished edge of the planting at the front of the model.
    for (const x of [4.79, 8.8]) assert.ok(project(x, 10.07).y < -1);
  }
});
