/* BOKAN STUDIO PRO — real-time noise gate AudioWorklet processor. */
class BokanGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'threshold', defaultValue: -45, minValue: -120, maxValue: 0, automationRate: 'k-rate' },
      { name: 'attack', defaultValue: 0.005, minValue: 0.0005, maxValue: 1, automationRate: 'k-rate' },
      { name: 'release', defaultValue: 0.08, minValue: 0.005, maxValue: 2, automationRate: 'k-rate' }
    ];
  }
  constructor() { super(); this.env = 0; }
  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    if (!input || !input[0]) return true;
    const threshold = Math.pow(10, (params.threshold[0] || -45) / 20);
    const atk = 1 - Math.exp(-1 / (sampleRate * Math.max(0.0005, params.attack[0] || 0.005)));
    const rel = 1 - Math.exp(-1 / (sampleRate * Math.max(0.005, params.release[0] || 0.08)));
    for (let c = 0; c < output.length; c++) {
      const src = input[c] || input[0];
      const dst = output[c];
      for (let i = 0; i < dst.length; i++) {
        const level = Math.abs(src[i] || 0);
        const target = level >= threshold ? 1 : 0;
        this.env += (target - this.env) * (target > this.env ? atk : rel);
        dst[i] = (src[i] || 0) * this.env;
      }
    }
    return true;
  }
}
registerProcessor('bokan-gate', BokanGateProcessor);
