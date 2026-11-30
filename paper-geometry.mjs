export function deformPaper(geometry, radius, width, height, time, index, lift = 0) {
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const flex = Math.sin(time * .0007 + index * 1.3);
  for (let vertex = 0; vertex < position.count; vertex++) {
    const u = (uv.getX(vertex) - .5) * width;
    const v = (uv.getY(vertex) - .5) * height;
    const curve = u / radius;
    const edge = Math.pow(Math.abs(u) / (width * .5), 2);
    position.setXYZ(vertex,
      radius * Math.sin(curve),
      v + Math.sin(curve) * .075 * flex + edge * .045 * Math.sin(time * .0009 + index),
      radius * (Math.cos(curve) - 1) + edge * .07 * flex + lift * .10);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}
