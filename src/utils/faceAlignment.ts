export interface FaceLandmarkBoxes {
  leftEye: [number, number, number, number];
  rightEye: [number, number, number, number];
  mouth: [number, number, number, number];
}

export interface RawFaceLandmarks {
  leftEye?: [number, number, number, number];
  rightEye?: [number, number, number, number];
  mouth?: [number, number, number, number];
}

/**
 * বাংলা মন্তব্য: ফেস ল্যান্ডমার্ক বক্সগুলোকে WebGL হলোগ্রাম শেডার ইউনিফর্মে রূপান্তর করে।
 */
export function landmarksToShaderFeatures(
  landmarks?: RawFaceLandmarks | null
): FaceLandmarkBoxes | null {
  if (!landmarks) return null;
  const validQuad = (v: unknown): v is [number, number, number, number] =>
    Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number' && Number.isFinite(n));

  if (validQuad(landmarks.leftEye) && validQuad(landmarks.rightEye) && validQuad(landmarks.mouth)) {
    return {
      leftEye: landmarks.leftEye,
      rightEye: landmarks.rightEye,
      mouth: landmarks.mouth,
    };
  }
  return null;
}
