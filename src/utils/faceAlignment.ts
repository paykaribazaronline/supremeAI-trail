export interface FaceLandmarkBox {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface FaceLandmarks {
  leftEye?: FaceLandmarkBox | [number, number, number, number];
  rightEye?: FaceLandmarkBox | [number, number, number, number];
  mouth?: FaceLandmarkBox | [number, number, number, number];
}

export interface ShaderFaceFeatures {
  leftEye: [number, number, number, number];
  rightEye: [number, number, number, number];
  mouth: [number, number, number, number];
}

function toVec4(
  box: FaceLandmarkBox | [number, number, number, number] | undefined,
  fallback: [number, number, number, number]
): [number, number, number, number] {
  if (!box) return fallback;
  if (Array.isArray(box) && box.length === 4 && box.every((n) => Number.isFinite(n))) {
    return [box[0], box[1], box[2], box[3]];
  }
  if (!Array.isArray(box) && Number.isFinite(box.cx) && Number.isFinite(box.cy)) {
    return [box.cx, box.cy, box.rx || fallback[2], box.ry || fallback[3]];
  }
  return fallback;
}

/**
 * Converts normalized face landmarks into shader-space vec4 feature boxes
 * (uCenter, vCenter, halfWidth, halfHeight).
 */
export function landmarksToShaderFeatures(
  landmarks?: FaceLandmarks | null
): ShaderFaceFeatures | null {
  if (!landmarks) return null;
  if (!landmarks.leftEye && !landmarks.rightEye && !landmarks.mouth) return null;

  return {
    leftEye: toVec4(landmarks.leftEye, [0.41, 0.56, 0.055, 0.028]),
    rightEye: toVec4(landmarks.rightEye, [0.59, 0.56, 0.055, 0.028]),
    mouth: toVec4(landmarks.mouth, [0.5, 0.36, 0.075, 0.032]),
  };
}
