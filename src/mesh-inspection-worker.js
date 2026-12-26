import * as THREE from 'three';
import { inspectMeshGeometry } from './mesh-repair.js';

self.onmessage = ({ data: { positions, indices } }) => {
  const geometry = new THREE.BufferGeometry();
  try {
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    if (indices) geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const stats = inspectMeshGeometry(geometry);
    const hasIssues = Boolean(stats.holeCount || stats.openBoundaryCount || stats.misorientedFaces ||
      stats.nonManifoldEdges || stats.degenerateFaces || stats.duplicateFaces || stats.orientationConflicts);
    self.postMessage({ ok: true, stats, hasIssues, triangles: stats.triangleCount });
  } catch (error) {
    self.postMessage({ ok: false, error: error?.message || String(error) });
  } finally {
    geometry.dispose();
  }
};
