// Smoke-test stub: every THREE symbol is a Proxy that accepts any construct/call/get/set.
function mock(name) {
  const store = Object.create(null);
  const fn = function () {};
  return new Proxy(fn, {
    get(t, k) {
      if (k in store) return store[k];
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      const v = mock(name + '.' + String(k)); store[k] = v; return v;
    },
    set(t, k, v) { store[k] = v; return true; },
    apply() { return mock(name + '()'); },
    construct() { return mock('new ' + name); },
  });
}
export const AdditiveBlending = mock('AdditiveBlending');
export const BackSide = mock('BackSide');
export const BoxGeometry = mock('BoxGeometry');
export const BufferGeometry = mock('BufferGeometry');
export const CanvasTexture = mock('CanvasTexture');
export const CircleGeometry = mock('CircleGeometry');
export const Color = mock('Color');
export const ConeGeometry = mock('ConeGeometry');
export const CustomBlending = mock('CustomBlending');
export const CylinderGeometry = mock('CylinderGeometry');
export const DoubleSide = mock('DoubleSide');
export const DynamicDrawUsage = mock('DynamicDrawUsage');
export const Float32BufferAttribute = mock('Float32BufferAttribute');
export const FogExp2 = mock('FogExp2');
export const Group = mock('Group');
export const HalfFloatType = mock('HalfFloatType');
export const HemisphereLight = mock('HemisphereLight');
export const InstancedBufferAttribute = mock('InstancedBufferAttribute');
export const InstancedBufferGeometry = mock('InstancedBufferGeometry');
export const InstancedMesh = mock('InstancedMesh');
export const LatheGeometry = mock('LatheGeometry');
export const MathUtils = mock('MathUtils');
export const Matrix4 = mock('Matrix4');
export const Mesh = mock('Mesh');
export const MeshBasicMaterial = mock('MeshBasicMaterial');
export const MeshPhysicalMaterial = mock('MeshPhysicalMaterial');
export const MeshStandardMaterial = mock('MeshStandardMaterial');
export const NoToneMapping = mock('NoToneMapping');
export const OneFactor = mock('OneFactor');
export const OneMinusSrcAlphaFactor = mock('OneMinusSrcAlphaFactor');
export const OrthographicCamera = mock('OrthographicCamera');
export const PCFSoftShadowMap = mock('PCFSoftShadowMap');
export const PerspectiveCamera = mock('PerspectiveCamera');
export const PlaneGeometry = mock('PlaneGeometry');
export const PMREMGenerator = mock('PMREMGenerator');
export const Quaternion = mock('Quaternion');
export const Raycaster = mock('Raycaster');
export const RepeatWrapping = mock('RepeatWrapping');
export const Scene = mock('Scene');
export const ShaderMaterial = mock('ShaderMaterial');
export const SphereGeometry = mock('SphereGeometry');
export const SpotLight = mock('SpotLight');
export const SRGBColorSpace = mock('SRGBColorSpace');
export const TorusGeometry = mock('TorusGeometry');
export const Vector2 = mock('Vector2');
export const Vector3 = mock('Vector3');
export const WebGLRenderer = mock('WebGLRenderer');
export const WebGLRenderTarget = mock('WebGLRenderTarget');
