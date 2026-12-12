// Per-profile synthesis tuning: pulses per revolution, pipe delay in ms,
// bank modulation, decay, exhaust bandwidth, upper harmonics, boost.
const voicing=[
  [3,4.1,.145,980,9800,.068,0], [3,5.6,.23,670,5400,.068,.7],
  [3,3.1,.145,1340,13800,.124,0], [3,6.7,.045,770,6800,.1,1.5],
  [3,4.8,.085,1080,11200,.158,1.15], [2,2.8,.032,1660,15400,.23,.74],
  [3,3.7,.18,1190,11400,.15,0], [4,7.6,.31,595,5300,.042,0],
  [5,2.4,.098,1500,15100,.22,0]
]
// BEGIN GAINS
const gains=[
[[0.0119, 0.0, 0.0905, 0.0861, 0.0376, 0.9394, 0.0, 0.1425, 0.0171, 0.0759, 0.0, 0.1752, 0.086, 0.0979, 0.0219, 0.0, 0.0, 0.0732, 0.0538, 0.0182, 0.0112, 0.0148, 0.0, 0.1071, 0.0404, 0.0019, 0.0149, 0.0136, 0.0197, 0.0549], [0.0154, 0.0529, 0.0201, 0.0338, 0.041, 0.9018, 0.069, 0.029, 0.0933, 0.1133, 0.0292, 0.1254, 0.0783, 0.0241, 0.017, 0.0926, 0.0953, 0.2595, 0.0373, 0.0345, 0.0222, 0.0531, 0.0302, 0.0609, 0.0156, 0.1102, 0.0814, 0.1024, 0.0444, 0.0527]],
[[0.0011, 0.0086, 0.0089, 0.0, 0.0974, 0.1495, 0.1099, 0.008, 0.0, 0.0069, 0.1804, 0.25, 0.1566, 0.0, 0.0307, 0.0239, 0.408, 0.522, 0.2897, 0.0238, 0.0239, 0.0, 0.2842, 0.4079, 0.241, 0.0266, 0.0664, 0.0, 0.0, 0.0175], [0.0, 0.1346, 0.1672, 0.0438, 0.0204, 0.5949, 0.0354, 0.0586, 0.1263, 0.226, 0.1306, 0.1492, 0.1524, 0.2172, 0.4084, 0.1633, 0.1018, 0.1322, 0.1824, 0.1364, 0.0953, 0.12, 0.0882, 0.1359, 0.0842, 0.0335, 0.2209, 0.1305, 0.0531, 0.1284]],
[[0.0, 0.1391, 0.0, 0.0136, 0.1294, 0.9543, 0.0024, 0.0314, 0.0273, 0.0255, 0.0036, 0.0439, 0.0268, 0.0025, 0.0156, 0.0304, 0.0, 0.1813, 0.0446, 0.0765, 0.0354, 0.0124, 0.0079, 0.0486, 0.0075, 0.015, 0.0088, 0.0169, 0.008, 0.0396], [0.0699, 0.1161, 0.2655, 0.023, 0.0964, 0.9412, 0.0172, 0.0155, 0.0224, 0.0057, 0.0157, 0.1132, 0.0116, 0.0087, 0.0178, 0.0098, 0.0091, 0.0142, 0.0029, 0.01, 0.0043, 0.0136, 0.006, 0.0084, 0.0027, 0.0021, 0.0028, 0.0016, 0.003, 0.0079]],
[[0.0, 0.0235, 0.0961, 0.1383, 0.129, 0.9367, 0.1044, 0.1057, 0.0, 0.048, 0.0, 0.1948, 0.0379, 0.0211, 0.0, 0.0061, 0.0, 0.0171, 0.0514, 0.015, 0.0147, 0.0186, 0.0, 0.0707, 0.0, 0.0147, 0.019, 0.0018, 0.0249, 0.0542], [0.0, 0.1554, 0.0458, 0.3392, 0.0994, 0.4935, 0.3067, 0.14, 0.486, 0.1533, 0.0, 0.2959, 0.0779, 0.0392, 0.043, 0.0147, 0.0386, 0.2205, 0.0, 0.0505, 0.0936, 0.0197, 0.1152, 0.0938, 0.0609, 0.0694, 0.1081, 0.1077, 0.1263, 0.0554]],
[[0.001, 0.0019, 0.0019, 0.0078, 0.0477, 0.996, 0.0478, 0.0186, 0.0, 0.0215, 0.0, 0.0311, 0.0, 0.0126, 0.0022, 0.0164, 0.0, 0.0184, 0.0004, 0.0154, 0.0023, 0.0032, 0.0, 0.0035, 0.0024, 0.008, 0.0, 0.0008, 0.014, 0.0143], [0.0238, 0.2161, 0.128, 0.1602, 0.0656, 0.8604, 0.1326, 0.2364, 0.0547, 0.101, 0.0381, 0.2108, 0.0373, 0.052, 0.0264, 0.0649, 0.0302, 0.1039, 0.079, 0.0446, 0.024, 0.0147, 0.0096, 0.0259, 0.0196, 0.0353, 0.0181, 0.0152, 0.0205, 0.0194]],
[[0.0417, 0.2315, 0.0, 0.3188, 0.0022, 0.7383, 0.0, 0.0858, 0.0, 0.299, 0.1105, 0.1673, 0.0, 0.0033, 0.0, 0.3531, 0.0461, 0.0934, 0.1098, 0.1157], [0.2949, 0.1948, 0.1139, 0.877, 0.0025, 0.0451, 0.0769, 0.1975, 0.0452, 0.0323, 0.0276, 0.1209, 0.0469, 0.0079, 0.0557, 0.0987, 0.0319, 0.0612, 0.0171, 0.0855]],
[[0.0037, 0.0449, 0.1034, 0.2088, 0.1772, 0.1332, 0.0, 0.0, 0.0959, 0.0, 0.0636, 0.6781, 0.0, 0.0491, 0.0205, 0.0083, 0.0297, 0.5617, 0.116, 0.0269, 0.0328, 0.0883, 0.0238, 0.2085, 0.0375, 0.0225, 0.1751, 0.029, 0.0334, 0.0239], [0.0101, 0.0106, 0.0434, 0.0, 0.137, 0.9225, 0.0, 0.0, 0.1094, 0.0177, 0.0303, 0.3149, 0.0424, 0.0563, 0.0385, 0.0195, 0.0164, 0.0211, 0.0047, 0.0127, 0.0058, 0.0199, 0.0284, 0.014, 0.0143, 0.0135, 0.0098, 0.0156, 0.0118, 0.0758]],
[[0.0, 0.0124, 0.031, 0.8725, 0.0, 0.0, 0.1108, 0.2216, 0.0, 0.0258, 0.1653, 0.088, 0.0382, 0.0, 0.0468, 0.193, 0.0965, 0.0, 0.0435, 0.0297, 0.0555, 0.0, 0.2361, 0.1084, 0.0935, 0.0115, 0.0, 0.0286, 0.047, 0.0374, 0.0107, 0.0145, 0.0031, 0.0003, 0.0331, 0.0299, 0.025, 0.0181, 0.008, 0.0183], [0.0299, 0.2555, 0.243, 0.4643, 0.2091, 0.0852, 0.132, 0.1924, 0.3356, 0.5296, 0.1165, 0.2025, 0.138, 0.1031, 0.0547, 0.1551, 0.0527, 0.0803, 0.1398, 0.0375, 0.0326, 0.0533, 0.0556, 0.0483, 0.0248, 0.0521, 0.0435, 0.0196, 0.0378, 0.0195, 0.0158, 0.0154, 0.0145, 0.0105, 0.0237, 0.0059, 0.0074, 0.0201, 0.0125, 0.0197]],
[[0.0009, 0.3304, 0.0, 0.624, 0.0, 0.5028, 0.0, 0.0652, 0.0849, 0.1074, 0.1281, 0.0, 0.0489, 0.1143, 0.0053, 0.0622, 0.0173, 0.0604, 0.0923, 0.0646, 0.1054, 0.0532, 0.22, 0.0334, 0.0505, 0.0661, 0.0553, 0.1177, 0.0947, 0.1092, 0.1358, 0.027, 0.0185, 0.0604, 0.0513, 0.0213, 0.0327, 0.0562, 0.0846, 0.0667, 0.0375, 0.0552, 0.0526, 0.0437, 0.049, 0.0529, 0.0226, 0.0421, 0.035, 0.0714], [0.0414, 0.0284, 0.0, 0.0987, 0.3734, 0.3712, 0.1172, 0.0495, 0.0, 0.6582, 0.1776, 0.097, 0.0693, 0.0321, 0.0, 0.0299, 0.0634, 0.0, 0.0504, 0.0917, 0.0612, 0.0234, 0.089, 0.113, 0.0806, 0.0832, 0.1246, 0.1031, 0.02, 0.14, 0.0434, 0.1647, 0.0913, 0.0401, 0.0784, 0.0108, 0.0944, 0.0964, 0.0512, 0.1083, 0.0894, 0.0733, 0.0791, 0.0528, 0.0839, 0.0153, 0.0409, 0.0442, 0.0439, 0.029]]
]
// END GAINS
// Two revolutions per table. Use synthesized phases and interpolate low/high spectra.
const tables=gains.map(pair=>pair.map(amplitudes=>{
  const values=new Float32Array(2049)
  for(let j=0;j<2048;j++){
    for(let k=0;k<amplitudes.length;k++){
      values[j]+=amplitudes[k]*Math.sin((k+1)*j*Math.PI/1024 + .36*Math.sin(7*k))
    }
  }
  values[2048]=values[0]
  return values
}))
class EngineSynth {
  constructor(rate) {
    this.rate = rate
    this.rpm = this.phase = this.load = this.noise = this.whistle = 0
    this.puff = this.snap = this.intake = this.last = this.low = this.high = 0
    this.delay = new Float32Array(4096)
    this.index = this.burst = this.cut = this.cycle = 0
    this.drive = [0,0,0,0,0,0]
    this.revPhase=this.nextPop=this.clock=this.ring=this.vent=0
    this.weights = [1,.91,1.04,.96,.87,1.08]
  }
  set(next) {
    const [rpm,,,shift,pop,level] = next
    const changed=shift !== this.drive[3]
    if(changed && rpm>0) this.cut=.083
    // A shift makes a short report. Closing the throttle trails several smaller pops.
    if(!level || !rpm) this.snap=this.burst=0
    else if((changed || pop!==this.drive[4]) && this.rpm>2450){
      this.burst=(changed?.13:.34)*(level===2?1.5:1)
      this.nextPop=changed?.042:.008
      this.vent=.28
    }
    this.drive = next
  }
  fill(left, right) {
    const [rpm,load,model,,,level,limiter] = this.drive
    const [light,hard]=tables[model]
    const dt = 1/this.rate, buf = this.delay
    const [order,ms,bankGain,fall,filter,harmonic,boost]=voicing[model]
    const a = Math.round((ms*.001)*this.rate)
    const b = Math.round(.0097*this.rate)
    const decay = Math.exp(-dt*fall)
    const softness = 1-Math.exp(-dt*filter)
    const dc = 1-Math.exp(-dt*165)
    for(let i=0; i<left.length; i++){
      const air = Math.random()*2-1
      this.noise += (air-this.noise)*dt*63
      this.rpm += (rpm-this.rpm)*dt*(this.cut>0?58:39)
      this.load += (load-this.load)*dt*27
      const r = this.rpm, v = Math.min(1,r/9000), t = this.load
      this.cut -= dt
      this.burst -= dt
      this.clock+=dt
      this.vent-=dt
      this.nextPop-=dt
      if(this.burst>0 && this.nextPop<=0){
        this.snap=(level===2?1.22:.79)*(.86+.3*air)
        this.ring=0
        this.nextPop=(.094+.044*air)*(level===2?.68:1)
      }
      const rotations=r*dt/60*(1+this.noise*(.37-.26*v))
      this.revPhase=(this.revPhase+rotations*1024)%2048
      this.phase+=rotations*order
      if(this.phase>=1){
        this.phase -= 1
        this.cycle = (this.cycle+1)%(model===7?8:6)
        const strength = (model===7?[1,.62,1.12,.53,.86,1.11,.59,.87][this.cycle]:this.weights[this.cycle])*(1+air*.049)
        this.puff = strength*(this.cut>0 || (limiter && this.clock%0.088<.037) ?.09:1)*(1+t*.42)

      }
      this.puff *= decay
      this.snap *= 1-dt*64
      this.ring+=dt*(100+136*this.snap)
      const angle = Math.PI*2*this.phase
      const bank = (this.cycle%2? -1:1)*Math.sin(angle*.5)
      this.intake += (air-this.intake)*dt*9200
      const pulse = this.puff*(1+air*.094)+this.snap*(.69*Math.sin(6.283*this.ring)+air*.79)
      const throat = bank*bankGain + .18*Math.sin(angle-.34) +
        Math.sin(angle*2+.6)*harmonic*v + this.intake*(.045+.21*v)*(.4+t)
      let sound = pulse+throat
      if(model===7) sound+=.16*Math.sin((this.cycle+this.phase)*Math.PI/2)
      if(model===8) sound+=.21*v*Math.sin(angle*3)
      if(model===6) sound+=.2*Math.max(0,v-.55)*Math.sin(angle*4)
      if(model===5) sound+=.095*Math.sin(angle*3.0)
      if(boost){
        this.whistle = (this.whistle + dt*(550+1720*v))%1
        sound += boost*(.078*v*t*Math.sin(Math.PI*2*this.whistle)+(.13*v+Math.max(0,this.vent)*1.6)*this.intake)
      }
      const p = this.index, x = buf[(p-a)&4095], y = buf[(p-b)&4095]
      buf[p] = sound+.32*x-.18*y
      this.index = (p+1)&4095
      this.low += softness*(sound+.54*x-.27*y-this.low)
      this.last += dc*(this.low-this.last)
      const gain = Math.min(1,r/660)*(.46+.35*v+.42*t)*(this.cut>0?.53:1)
      const cursor=this.revPhase|0, frac=this.revPhase-cursor
      const lightTone=light[cursor]+frac*(light[cursor+1]-light[cursor])
      const hardTone=hard[cursor]+frac*(hard[cursor+1]-hard[cursor])
      const blend=Math.min(1,.78*v+.28*t)
      const timbre=lightTone+(hardTone-lightTone)*blend
      const mute=limiter && this.clock%0.088<.037
      const mix = (.69*(this.low-this.last)+.44*timbre)*(mute?.3:1)*gain
      this.high += dc*(x-y-this.high)
      const width = .115*(x-y-this.high)*gain
      left[i] = .84*Math.tanh(mix+width)
      right[i] = .84*Math.tanh(mix-width)
    }
  }
}
if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('engine-synth',class extends AudioWorkletProcessor {
    constructor(){
      super()
      this.motor = new EngineSynth(sampleRate)
      this.port.onmessage = e=>this.motor.set(e.data)
    }
    process(_,outputs){
      this.motor.fill(outputs[0][0],outputs[0][1])
      return true
    }
  })
}
if (typeof module!=='undefined') module.exports=EngineSynth
