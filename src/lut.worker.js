import { generateLUT, cubeText } from "./engine.js";
self.onmessage = ({ data: { grade, size, id, name } }) => {
  try {
    const data = generateLUT(grade, size);
    const text = name !== undefined ? cubeText(data, size, name) : undefined;
    self.postMessage({ id, size, data, text }, [data.buffer]);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
