// Procedural aircraft. Every airframe is split into part groups that match the
// upgrade slots so the hangar can animate them on and off individually.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft, wing, taper, mirror, both, lathe, cyl, box, at, missileGeo, warp, orient } from './geo.js?v=60';
import { makeMaterials, inkMaterial, skinMaterial } from './materials.js?v=60';
import { resolveLivery, liveryKey } from './livery.js?v=60';
import { Stamper } from './decals.js?v=60';
import { byId, defaultParts } from './data.js?v=60';
import { storeParts, storeDims } from './storegeo.js?v=60';
import { RigBuilder, RIG, rigPetals, rigStabs, rigCanards, rigFlaperons, rigRudder, rigBrakes, rigBayDoors, rigBayMissile, rigConsts, rigSweep, rigProto, rigInstance, rigGear } from './anim.js?v=60';

const D = Math.PI / 180;

class PartBuilder {
  constructor(mats) { this.mats = mats; this.lists = {}; }
  add(mat, ...geos) { (this.lists[mat] ??= []).push(...geos.flat()); return this; }
  build(name) {
    const g = new THREE.Group(); g.name = name;
    for (const k in this.lists) {
      const list = this.lists[k].map(x => { if (k !== 'decal' && x.attributes.uv) x.deleteAttribute('uv'); return x; });
      const geo = mergeGeometries(list.map(x => x.index ? x : indexed(x)), false);
      const m = new THREE.Mesh(geo, this.mats[k]);
      m.castShadow = m.receiveShadow = k !== 'glass' && !k.startsWith('nav') && k !== 'team' && k !== 'decal';
      if (k === 'decal') m.receiveShadow = true;
      m.userData.mat = k;
      g.add(m);
    }
    return g;
  }
}
function indexed(g) { const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); return g; }

// Shared detail bits
function navLights(B, lx, ly, lz) {
  B.add('navR', at(new THREE.SphereGeometry(0.07, 6, 4), lx, ly, lz));
  B.add('navG', at(new THREE.SphereGeometry(0.07, 6, 4), -lx, ly, lz));
}
function pitot(B, x, y, z, len = 0.8) { B.add('chrome', at(cyl(0.02, 0.012, len, 6), x, y, z + len / 2)); }
function antenna(B, x, y, z, h = 0.5) {
  const g = box(0.03, h, 0.18); g.translate(0, h / 2, 0); g.rotateX(-20 * D); g.translate(x, y, z);
  B.add('metal', g);
}

// ---------- Propeller-era airframes ----------
// Shapes are measured from scale reference models (see skyace_ref/likeness): game units are metres,
// +Z forward, spinner tip at ztip. fus: [z, yBottom, yTop, half-widths at 9 cosine-spaced heights];
// wing/hstab: [span, LE z, chord, mid y, t/c]; fin: [y, LE z, chord]; canopy: [z, base y, top y, half-width].
const PROP_CFG = {
  kestrel: {
    ztip: 4.934,
    fus: [[4.184,-0.528,0.392,0.167,0.233,0.285,0.348,0.378,0.378,0.356,0.306,0.241],[3.884,-0.623,0.437,0.2,0.292,0.354,0.399,0.41,0.406,0.386,0.349,0.271],[3.584,-0.693,0.467,0.231,0.329,0.393,0.421,0.422,0.417,0.398,0.359,0.29],[3.284,-0.745,0.515,0.253,0.361,0.411,0.431,0.429,0.419,0.4,0.361,0.26],[2.984,-0.787,0.533,0.258,0.369,0.419,0.436,0.432,0.422,0.403,0.361,0.264],[2.684,-0.815,0.545,0.278,0.374,0.429,0.439,0.434,0.423,0.405,0.359,0.265],[2.384,-0.843,0.557,0.294,0.386,0.429,0.441,0.436,0.425,0.402,0.357,0.26],[2.084,-0.839,0.579,0.169,0.313,0.412,0.442,0.436,0.424,0.4,0.35,0.242],[1.784,-0.837,0.601,0.173,0.32,0.416,0.44,0.434,0.419,0.395,0.336,0.226],[1.484,-0.838,0.669,0.176,0.326,0.422,0.443,0.435,0.417,0.381,0.301,0.213],[1.184,-0.872,0.709,0.184,0.338,0.428,0.442,0.428,0.399,0.344,0.289,0.229],[0.884,-0.889,0.471,0.306,0.338,0.382,0.435,0.44,0.43,0.412,0.391,0.374],[0.584,-1.1,0.525,0.349,0.361,0.361,0.414,0.439,0.43,0.409,0.382,0.362],[0.284,-1.109,0.58,0.351,0.392,0.392,0.392,0.436,0.423,0.398,0.367,0.347],[-0.016,-1.087,0.635,0.352,0.419,0.426,0.428,0.422,0.412,0.385,0.351,0.327],[-0.316,-1.046,0.689,0.378,0.414,0.417,0.421,0.418,0.401,0.369,0.327,0.291],[-0.616,-0.993,0.744,0.382,0.406,0.408,0.41,0.406,0.381,0.343,0.277,0.194],[-0.916,-0.917,0.583,0.37,0.391,0.393,0.395,0.391,0.369,0.334,0.272,0.162],[-1.216,-0.822,0.578,0.345,0.37,0.375,0.381,0.374,0.354,0.315,0.244,0.143],[-1.516,-0.701,0.559,0.316,0.351,0.36,0.36,0.353,0.328,0.289,0.234,0.142],[-1.816,-0.536,0.544,0.307,0.333,0.34,0.337,0.323,0.296,0.262,0.207,0.133],[-2.116,-0.469,0.531,0.244,0.303,0.317,0.312,0.297,0.272,0.238,0.178,0.121],[-2.416,-0.419,0.501,0.245,0.283,0.29,0.286,0.272,0.248,0.216,0.172,0.121],[-2.716,-0.374,0.466,0.226,0.258,0.261,0.257,0.244,0.224,0.193,0.16,0.118],[-3.016,-0.326,0.434,0.189,0.227,0.23,0.226,0.214,0.197,0.166,0.133,0.09],[-3.316,-0.295,0.385,0.145,0.193,0.197,0.195,0.185,0.168,0.149,0.121,0.088],[-3.616,-0.247,0.353,0.126,0.156,0.161,0.159,0.153,0.138,0.119,0.09,0.076],[-3.916,-0.197,0.303,0.102,0.121,0.123,0.122,0.116,0.104,0.091,0.076,0.073],[-4.066,-0.162,0.302,0.102,0.103,0.103,0.103,0.103,0.103,0.091,0.076,0.073],[-4.216,-0.136,0.3,0.088,0.088,0.088,0.088,0.088,0.088,0.088,0.076,0.073],[-4.366,-0.107,0.297,0.069,0.069,0.069,0.069,0.069,0.069,0.069,0.069,0.069],[-4.516,-0.067,0.299,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048,0.048],[-4.666,-0.008,0.294,0.03,0.03,0.03,0.03,0.03,0.03,0.03,0.03,0.03]],
    wing: [[0.0,2.463,2.527,-0.537,0.146],[0.996,2.463,2.527,-0.537,0.146],[1.496,2.29,2.26,-0.494,0.153],[1.996,2.231,2.107,-0.451,0.152],[2.496,2.195,1.978,-0.409,0.148],[2.996,2.156,1.846,-0.366,0.144],[3.496,2.118,1.715,-0.323,0.14],[3.996,2.079,1.473,-0.281,0.143],[4.496,2.041,1.478,-0.236,0.128],[4.996,2.002,1.359,-0.193,0.12],[5.068,1.996,1.342,-0.187,0.119],[5.318,1.977,1.283,-0.165,0.115],[5.468,1.962,1.259,-0.152,0.111],[5.568,1.903,0.96,-0.144,0.13],[5.628,1.805,0.681,-0.138,0.138],[5.658,1.582,0.054,-0.131,0.17]],
    hstab: [[0.0,-2.904,1.119,0.372,0.119],[0.37,-2.904,1.119,0.372,0.119],[0.67,-2.959,1.029,0.372,0.12],[0.97,-3.013,0.938,0.372,0.12],[1.27,-3.068,0.972,0.371,0.109],[1.57,-3.123,0.882,0.371,0.11],[1.709,-3.148,0.84,0.371,0.11],[1.859,-3.177,0.792,0.371,0.102],[1.949,-3.231,0.66,0.371,0.078],[1.994,-3.298,0.285,0.371,0.07]],
    fin: [[0.214,-3.102,1.72],[0.75,-3.102,1.72],[0.95,-3.495,1.122],[1.15,-3.609,0.974],[1.35,-3.703,0.846],[1.484,-3.766,0.912],[1.614,-3.827,0.826],[1.684,-3.876,0.719],[1.719,-3.927,0.375]],
    canopy: [[1.568,0.307,0.604,0.271],[1.418,0.334,0.704,0.354],[1.268,0.361,0.805,0.368],[1.118,0.388,0.888,0.382],[0.968,0.416,0.944,0.346],[0.818,0.443,0.97,0.351],[0.668,0.47,0.975,0.348],[0.518,0.497,0.968,0.34],[0.368,0.525,0.949,0.33],[0.218,0.552,0.923,0.322],[0.068,0.579,0.888,0.308],[-0.082,0.607,0.846,0.289],[-0.232,0.634,0.798,0.262],[-0.382,0.661,0.744,0.21],[-0.532,0.688,0.718,0.117]],
    spinner: [[0.035,4.929],[0.125,4.869],[0.174,4.809],[0.212,4.749],[0.243,4.689],[0.271,4.629],[0.295,4.569],[0.316,4.509],[0.337,4.449],[0.354,4.389],[0.368,4.329]],
    bladeR: 1.714,
    bladeZ: 4.48,
    exh: {"z0":3.975,"z1":3.032,"x":0.503,"y0":0.028,"y1":0.147},
    scoop: [{"z":0.865,"x1":0.34,"y0":-0.9,"y1":-0.867},{"z":0.745,"x1":0.394,"y0":-1.035,"y1":-0.843},{"z":0.625,"x1":0.405,"y0":-1.084,"y1":-0.76},{"z":0.505,"x1":0.41,"y0":-1.099,"y1":-0.727},{"z":0.385,"x1":0.414,"y0":-1.101,"y1":-0.707},{"z":0.265,"x1":0.417,"y0":-1.098,"y1":-0.682},{"z":0.145,"x1":0.422,"y0":-1.093,"y1":-0.665},{"z":0.025,"x1":0.428,"y0":-1.082,"y1":-0.366},{"z":-0.095,"x1":0.429,"y0":-1.067,"y1":-0.362},{"z":-0.215,"x1":0.425,"y0":-1.052,"y1":-0.332},{"z":-0.335,"x1":0.421,"y0":-1.034,"y1":-0.302},{"z":-0.455,"x1":0.416,"y0":-1.014,"y1":-0.277},{"z":-0.575,"x1":0.412,"y0":-0.992,"y1":-0.252},{"z":-0.695,"x1":0.407,"y0":-0.963,"y1":-0.25},{"z":-0.815,"x1":0.401,"y0":-0.935,"y1":-0.25},{"z":-0.935,"x1":0.395,"y0":-0.902,"y1":-0.25},{"z":-1.055,"x1":0.388,"y0":-0.867,"y1":-0.25},{"z":-1.175,"x1":0.383,"y0":-0.828,"y1":-0.25},{"z":-1.295,"x1":0.376,"y0":-0.781,"y1":-0.25},{"z":-1.415,"x1":0.368,"y0":-0.733,"y1":-0.251},{"z":-1.535,"x1":0.359,"y0":-0.682,"y1":-0.251},{"z":-1.655,"x1":0.351,"y0":-0.628,"y1":-0.251},{"z":-1.775,"x1":0.342,"y0":-0.551,"y1":-0.251},{"z":-1.895,"x1":0.334,"y0":-0.484,"y1":-0.251},{"z":-2.015,"x1":0.324,"y0":-0.466,"y1":-0.251},{"z":-2.135,"x1":0.315,"y0":-0.457,"y1":-0.251}],
    frames: [1.45,1.36],
    dorsal: true,
    kind: "inline",
    blades: 4,
    bladeW: 0.28,
    guns: 2.3,
    length: 10,
    chin: [-0.45,0.16,0.06,4.16],
    scoopLip: [0.8,-0.955,0.37,0.11],
  },
  gale: {
    ztip: 4.616,
    fus: [[3.866,-0.435,0.315,0.126,0.223,0.261,0.291,0.323,0.328,0.31,0.264,0.204],[3.566,-0.593,0.357,0.133,0.223,0.286,0.328,0.362,0.377,0.386,0.331,0.287],[3.266,-0.67,0.38,0.122,0.239,0.313,0.365,0.4,0.392,0.389,0.357,0.308],[2.966,-0.714,0.416,0.16,0.257,0.337,0.381,0.407,0.398,0.389,0.355,0.283],[2.666,-0.869,0.421,0.117,0.195,0.298,0.378,0.403,0.405,0.389,0.361,0.29],[2.366,-0.867,0.423,0.105,0.165,0.306,0.421,0.41,0.409,0.387,0.351,0.274],[2.066,-0.849,0.421,0.093,0.173,0.312,0.429,0.411,0.409,0.384,0.337,0.245],[1.766,-0.813,0.428,0.174,0.321,0.414,0.43,0.414,0.409,0.374,0.307,0.232],[1.466,-0.813,0.442,0.177,0.326,0.419,0.431,0.416,0.408,0.371,0.305,0.227],[1.166,-0.812,0.406,0.184,0.338,0.432,0.431,0.417,0.41,0.383,0.333,0.278],[0.866,-0.81,0.345,0.206,0.375,0.472,0.434,0.417,0.41,0.391,0.355,0.32],[0.566,-0.8,0.324,0.237,0.426,0.514,0.434,0.414,0.41,0.391,0.359,0.332],[0.266,-0.787,0.359,0.282,0.492,0.548,0.437,0.41,0.41,0.38,0.348,0.313],[-0.034,-0.766,0.424,0.349,0.595,0.489,0.415,0.403,0.387,0.348,0.299,0.269],[-0.334,-0.738,0.652,0.326,0.499,0.422,0.391,0.381,0.335,0.271,0.191,0.119],[-0.634,-0.707,0.623,0.262,0.423,0.377,0.375,0.375,0.311,0.25,0.186,0.125],[-0.934,-0.666,0.604,0.224,0.322,0.322,0.357,0.357,0.302,0.246,0.181,0.119],[-1.234,-0.625,0.585,0.165,0.277,0.304,0.339,0.34,0.29,0.233,0.168,0.116],[-1.534,-0.582,0.568,0.144,0.229,0.294,0.32,0.321,0.277,0.222,0.161,0.112],[-1.834,-0.535,0.555,0.135,0.219,0.272,0.301,0.301,0.263,0.214,0.155,0.103],[-2.134,-0.488,0.522,0.131,0.211,0.252,0.279,0.281,0.251,0.204,0.147,0.109],[-2.434,-0.446,0.484,0.121,0.182,0.232,0.254,0.256,0.235,0.191,0.15,0.118],[-2.734,-0.405,0.465,0.119,0.171,0.208,0.229,0.23,0.212,0.173,0.141,0.108],[-3.034,-0.363,0.427,0.109,0.156,0.185,0.204,0.204,0.188,0.162,0.132,0.09],[-3.334,-0.322,0.488,0.1,0.14,0.164,0.179,0.177,0.152,0.152,0.111,0.072],[-3.634,-0.279,0.734,0.082,0.132,0.14,0.137,0.137,0.121,0.071,0.056,0.052],[-3.934,-0.216,0.694,0.061,0.079,0.09,0.089,0.081,0.078,0.07,0.061,0.055],[-4.084,-0.173,0.649,0.061,0.079,0.09,0.089,0.081,0.078,0.07,0.061,0.055],[-4.234,-0.17,0.658,0.061,0.075,0.075,0.075,0.075,0.075,0.07,0.061,0.055],[-4.384,-0.127,0.692,0.039,0.039,0.039,0.039,0.039,0.039,0.039,0.039,0.039]],
    wing: [[0.0,2.57,2.582,-0.64,0.132],[0.519,2.57,2.582,-0.64,0.132],[1.019,2.564,2.452,-0.619,0.135],[1.519,2.551,2.397,-0.572,0.125],[2.019,2.531,2.328,-0.509,0.136],[2.519,2.496,2.229,-0.484,0.116],[3.019,2.452,2.1,-0.442,0.112],[3.519,2.397,1.938,-0.401,0.108],[4.019,2.336,1.743,-0.359,0.099],[4.519,2.266,1.502,-0.321,0.088],[5.019,2.151,1.155,-0.291,0.081],[5.024,2.15,1.151,-0.291,0.08],[5.274,2.054,0.897,-0.274,0.075],[5.424,1.961,0.648,-0.264,0.077],[5.524,1.862,0.415,-0.257,0.086],[5.584,1.772,0.225,-0.252,0.115],[5.614,1.709,0.088,-0.252,0.11]],
    hstab: [[0.0,-3.18,1.29,0.287,0.095],[0.374,-3.18,1.29,0.287,0.095],[0.674,-3.251,1.206,0.286,0.085],[0.974,-3.353,1.086,0.287,0.091],[1.274,-3.5,0.865,0.289,0.094],[1.319,-3.529,0.818,0.29,0.09],[1.469,-3.667,0.6,0.29,0.106],[1.559,-3.791,0.38,0.291,0.12],[1.604,-3.905,0.169,0.292,0.12]],
    fin: [[0.37,-3.531,1.054],[0.75,-3.531,1.054],[0.95,-3.62,0.92],[1.124,-3.736,0.728],[1.254,-3.824,0.547],[1.324,-3.911,0.366],[1.359,-3.992,0.199]],
    canopy: [[1.137,0.207,0.462,0.219],[0.987,0.226,0.564,0.257],[0.837,0.246,0.667,0.3],[0.687,0.265,0.719,0.34],[0.537,0.284,0.736,0.311],[0.387,0.304,0.736,0.306],[0.237,0.323,0.707,0.301],[0.087,0.342,0.676,0.244],[-0.063,0.362,0.676,0.244],[-0.213,0.381,0.676,0.244]],
    spinner: [[0.008,4.611],[0.076,4.551],[0.119,4.491],[0.149,4.431],[0.177,4.371],[0.202,4.311],[0.227,4.251],[0.245,4.191],[0.261,4.131],[0.277,4.071],[0.289,4.011]],
    bladeR: 1.335,
    bladeZ: 4.143,
    exh: {"z0":3.685,"z1":2.685,"x":0.479,"y0":0.078,"y1":0.207},
    rads: {"x":0.831,"st":[[1.587,0.305,0.13],[1.467,0.336,0.174],[1.347,0.342,0.187],[1.227,0.346,0.198],[1.107,0.338,0.189],[0.987,0.331,0.178],[0.867,0.322,0.168],[0.747,0.303,0.141],[0.627,0.284,0.113],[0.507,0.275,0.043]]},
    frames: [1.12,1.0,0.62],
    kind: "inline",
    blades: 4,
    bladeW: 0.25,
    guns: 1.9,
    cannon: true,
    length: 9.2,
  },
  // P-400 Airacobra (export P-39D): L 9.2, span 10.36. Measured off the FlightGear P-39D: engine behind the pilot
  // driving the prop through a shaft, car-door cockpit, cannon through the spinner, tricycle gear, exhausts aft of the cockpit.
  p400: {
    ztip: 4.38,
    fus: [[4.0,-0.3,0.39,0.17,0.23,0.29,0.33,0.34,0.33,0.3,0.24,0.17],[3.95,-0.323,0.411,0.19,0.26,0.31,0.35,0.36,0.35,0.32,0.25,0.19],[3.65,-0.403,0.471,0.23,0.29,0.36,0.41,0.42,0.4,0.36,0.28,0.2],[3.35,-0.476,0.524,0.23,0.3,0.38,0.43,0.44,0.43,0.37,0.29,0.2],[3.05,-0.52,0.56,0.3,0.37,0.43,0.47,0.47,0.45,0.39,0.3,0.2],[2.75,-0.54,0.59,0.3,0.37,0.43,0.47,0.47,0.45,0.39,0.3,0.2],[2.45,-0.55,0.61,0.31,0.37,0.43,0.47,0.47,0.45,0.39,0.3,0.2],[2.15,-0.6,0.56,0.31,0.38,0.44,0.47,0.47,0.45,0.38,0.3,0.24],[1.85,-0.77,0.48,0.31,0.4,0.46,0.47,0.47,0.43,0.36,0.32,0.3],[1.55,-0.81,0.48,0.31,0.4,0.46,0.47,0.47,0.43,0.37,0.34,0.33],[1.25,-0.83,0.48,0.31,0.4,0.46,0.47,0.47,0.43,0.37,0.34,0.33],[0.95,-0.846,0.5,0.31,0.4,0.46,0.47,0.47,0.43,0.37,0.34,0.33],[0.65,-0.842,0.53,0.31,0.4,0.46,0.47,0.47,0.43,0.37,0.33,0.31],[0.35,-0.827,0.55,0.31,0.4,0.46,0.47,0.46,0.43,0.37,0.31,0.28],[0.05,-0.811,0.7,0.3,0.38,0.44,0.46,0.46,0.44,0.38,0.29,0.19],[-0.25,-0.739,0.737,0.29,0.37,0.43,0.45,0.45,0.43,0.37,0.28,0.17],[-0.55,-0.684,0.75,0.27,0.35,0.41,0.44,0.44,0.41,0.35,0.25,0.14],[-0.85,-0.682,0.72,0.26,0.34,0.4,0.43,0.43,0.4,0.34,0.24,0.12],[-1.15,-0.629,0.674,0.25,0.33,0.38,0.41,0.42,0.4,0.35,0.27,0.18],[-1.45,-0.57,0.655,0.24,0.31,0.36,0.39,0.39,0.38,0.34,0.28,0.2],[-1.75,-0.508,0.638,0.244,0.296,0.325,0.355,0.364,0.351,0.308,0.247,0.176],[-2.05,-0.442,0.623,0.196,0.257,0.293,0.323,0.332,0.321,0.282,0.226,0.162],[-2.35,-0.382,0.607,0.163,0.223,0.261,0.29,0.299,0.289,0.253,0.205,0.15],[-2.65,-0.323,0.6,0.141,0.194,0.233,0.26,0.266,0.258,0.226,0.177,0.115],[-2.95,-0.262,0.58,0.13,0.17,0.21,0.23,0.23,0.22,0.19,0.13,0.07],[-3.25,-0.2,0.55,0.12,0.16,0.19,0.2,0.19,0.16,0.12,0.08,0.05],[-3.55,-0.137,0.5,0.1,0.14,0.16,0.15,0.13,0.1,0.08,0.06,0.05],[-3.85,-0.06,0.42,0.08,0.11,0.12,0.11,0.09,0.07,0.06,0.05,0.04],[-3.97,-0.02,0.36,0.03,0.03,0.03,0.03,0.03,0.03,0.03,0.03,0.03]],
    wing: [[0.0,1.855,2.718,-0.662,0.136],[0.55,1.855,2.718,-0.662,0.136],[0.95,1.824,2.423,-0.596,0.135],[1.35,1.792,2.321,-0.583,0.132],[1.75,1.756,2.215,-0.523,0.13],[2.15,1.719,2.108,-0.486,0.127],[2.55,1.683,2.002,-0.434,0.123],[2.95,1.646,1.896,-0.364,0.12],[3.35,1.61,1.784,-0.29,0.116],[3.75,1.574,1.669,-0.236,0.111],[4.15,1.537,1.554,-0.179,0.106],[4.55,1.494,1.406,-0.122,0.101],[4.95,1.365,0.999,-0.062,0.099],[5.0,1.333,0.919,-0.054,0.097],[5.1,1.24,0.652,-0.035,0.093],[5.15,1.173,0.452,-0.023,0.088],[5.2,1.095,0.232,-0.011,0.08]],
    hstab: [[0.0,-2.891,1.228,0.478,0.108],[0.3,-2.891,1.228,0.478,0.108],[0.55,-2.971,1.201,0.479,0.101],[0.8,-3.051,1.122,0.478,0.099],[1.05,-3.131,1.043,0.478,0.096],[1.3,-3.212,0.964,0.477,0.093],[1.55,-3.292,0.88,0.477,0.09],[1.8,-3.372,0.739,0.479,0.096],[2.0,-3.51,0.463,0.477,0.12],[2.05,-3.594,0.306,0.476,0.12]],
    fin: [[0.55,-2.925,1.665],[0.75,-2.925,1.665],[0.9,-3.043,1.528],[1.05,-3.13,1.406],[1.2,-3.218,1.256],[1.35,-3.308,1.08],[1.5,-3.388,0.89],[1.6,-3.514,0.629],[1.65,-3.591,0.469]],
    canopy: [[2.15,0.543,0.618,0.258],[2.0,0.462,0.791,0.33],[1.85,0.456,0.874,0.351],[1.7,0.464,0.943,0.365],[1.55,0.466,0.975,0.368],[1.4,0.469,0.987,0.37],[1.25,0.472,0.988,0.371],[1.1,0.474,0.976,0.36],[0.95,0.5,0.95,0.355],[0.8,0.53,0.922,0.351],[0.65,0.531,0.889,0.341],[0.5,0.532,0.857,0.331],[0.35,0.534,0.824,0.321],[0.2,0.554,0.791,0.302],[0.05,0.604,0.759,0.253]],
    spinner: [[.02,4.38],[.14,4.33],[.21,4.27],[.26,4.2],[.3,4.14],[.33,4.08],[.35,4.02],[.36,3.98]],
    bladeR: 1.57,
    bladeZ: 4.06,
    exh: {"z0":-.25,"z1":-1.25,"x":.43,"y0":.22,"y1":.32},
    frames: [2.02,1.15,.1],
    kind: "inline",
    trike: true,
    blades: 3,
    bladeW: .24,
    guns: 2.2,
    length: 9.2,
  },
  reisen: {
    ztip: 4.513,
    fus: [[3.963,-0.519,0.451,0.063,0.19,0.329,0.416,0.444,0.428,0.371,0.285,0.207],[3.763,-0.642,0.548,0.067,0.21,0.389,0.508,0.544,0.531,0.473,0.375,0.246],[3.463,-0.674,0.576,0.071,0.2,0.413,0.533,0.569,0.555,0.487,0.365,0.26],[3.163,-0.724,0.586,0.133,0.173,0.292,0.532,0.583,0.572,0.513,0.421,0.264],[2.863,-0.69,0.62,0.135,0.168,0.362,0.477,0.532,0.529,0.479,0.371,0.281],[2.563,-0.6,0.67,0.163,0.246,0.379,0.503,0.539,0.523,0.465,0.339,0.29],[2.263,-0.605,0.705,0.169,0.246,0.396,0.511,0.539,0.522,0.45,0.328,0.294],[1.963,-0.609,0.541,0.134,0.269,0.401,0.485,0.53,0.533,0.504,0.463,0.388],[1.663,-0.606,0.564,0.132,0.288,0.398,0.483,0.526,0.529,0.501,0.443,0.376],[1.363,-0.603,0.567,0.137,0.291,0.398,0.481,0.523,0.524,0.496,0.432,0.377],[1.063,-0.601,0.629,0.169,0.291,0.404,0.482,0.522,0.515,0.469,0.378,0.281],[0.763,-0.589,0.641,0.168,0.288,0.402,0.478,0.514,0.503,0.455,0.368,0.248],[0.463,-0.576,0.634,0.139,0.286,0.39,0.472,0.501,0.49,0.444,0.369,0.253],[0.163,-0.564,0.626,0.143,0.282,0.384,0.465,0.492,0.48,0.437,0.367,0.252],[-0.137,-0.55,0.62,0.139,0.273,0.379,0.446,0.477,0.465,0.42,0.348,0.248],[-0.437,-0.533,0.617,0.14,0.257,0.372,0.439,0.461,0.446,0.396,0.329,0.218],[-0.737,-0.517,0.593,0.132,0.256,0.352,0.422,0.444,0.431,0.384,0.319,0.228],[-1.037,-0.5,0.57,0.134,0.253,0.346,0.403,0.426,0.414,0.373,0.309,0.238],[-1.337,-0.478,0.552,0.135,0.246,0.332,0.385,0.399,0.386,0.341,0.271,0.198],[-1.637,-0.453,0.517,0.139,0.237,0.306,0.355,0.368,0.356,0.311,0.257,0.196],[-1.937,-0.428,0.482,0.137,0.206,0.275,0.325,0.336,0.325,0.291,0.241,0.182],[-2.237,-0.404,0.446,0.135,0.195,0.26,0.294,0.304,0.294,0.262,0.22,0.168],[-2.537,-0.387,0.373,0.098,0.159,0.213,0.257,0.268,0.263,0.238,0.201,0.134],[-2.837,-0.359,0.281,0.075,0.133,0.178,0.215,0.23,0.23,0.215,0.196,0.156],[-3.137,-0.317,0.253,0.08,0.119,0.157,0.184,0.193,0.191,0.179,0.156,0.127],[-3.437,-0.284,0.226,0.056,0.089,0.126,0.151,0.157,0.154,0.145,0.125,0.097],[-3.737,-0.234,0.156,0.046,0.078,0.099,0.116,0.12,0.119,0.116,0.098,0.089],[-4.037,-0.15,0.08,0.048,0.063,0.07,0.077,0.078,0.077,0.075,0.07,0.063],[-4.212,-0.123,0.027,0.029,0.045,0.048,0.049,0.049,0.049,0.048,0.044,0.044],[-4.362,-0.107,-0.007,0.024,0.024,0.025,0.025,0.025,0.025,0.025,0.023,0.023]],
    wing: [[0.0,2.854,2.507,-0.305,0.129],[0.648,2.854,2.507,-0.305,0.129],[1.148,2.813,2.365,-0.252,0.125],[1.648,2.773,2.241,-0.198,0.12],[2.148,2.733,2.117,-0.143,0.115],[2.648,2.694,1.993,-0.089,0.109],[3.148,2.654,1.869,-0.034,0.102],[3.648,2.615,1.745,0.02,0.094],[4.148,2.575,1.621,0.075,0.085],[4.648,2.535,1.497,0.129,0.075],[5.148,2.481,1.343,0.184,0.064],[5.326,2.447,1.26,0.203,0.061],[5.576,2.352,1.039,0.228,0.06],[5.726,2.252,0.833,0.245,0.06],[5.826,2.146,0.602,0.256,0.06],[5.886,2.042,0.351,0.262,0.073],[5.916,1.958,0.127,0.266,0.086]],
    hstab: [[0.0,-2.201,1.37,0.131,0.083],[0.452,-2.201,1.37,0.131,0.083],[0.752,-2.297,1.227,0.131,0.082],[1.052,-2.393,1.084,0.131,0.082],[1.352,-2.489,0.941,0.131,0.081],[1.652,-2.586,0.798,0.131,0.079],[1.923,-2.673,0.669,0.131,0.077],[2.073,-2.754,0.549,0.131,0.072],[2.163,-2.845,0.385,0.131,0.07],[2.208,-2.945,0.217,0.131,0.07]],
    fin: [[0.0,-2.643,1.525],[0.75,-2.643,1.525],[0.95,-2.804,1.31],[1.15,-2.964,1.096],[1.35,-3.125,0.881],[1.391,-3.159,0.83],[1.521,-3.271,0.636],[1.591,-3.376,0.431],[1.626,-3.457,0.237]],
    canopy: [[2.254,0.481,0.727,0.151],[2.104,0.484,0.842,0.255],[1.954,0.486,0.954,0.353],[1.804,0.489,1.034,0.36],[1.654,0.491,1.031,0.36],[1.504,0.493,1.036,0.36],[1.354,0.496,1.032,0.36],[1.204,0.498,1.021,0.36],[1.054,0.501,0.997,0.332],[0.904,0.503,0.962,0.332],[0.754,0.506,0.935,0.332],[0.604,0.508,0.902,0.332],[0.454,0.51,0.857,0.332],[0.304,0.513,0.81,0.327],[0.154,0.515,0.749,0.31],[0.004,0.518,0.679,0.281],[-0.146,0.52,0.631,0.146]],
    spinner: [[0.023,4.508],[0.118,4.448],[0.157,4.388],[0.182,4.328],[0.197,4.268],[0.203,4.208],[0.206,4.148],[0.206,4.088],[0.206,4.028]],
    bladeR: 1.514,
    bladeZ: 4.124,
    frames: [2.2,2.08,1.55,1.0,0.4],
    frameR: 0.014,
    dorsal: true,
    kind: "radial",
    blades: 3,
    bladeW: 0.22,
    guns: 2.4,
    length: 9.1,
    cowlFlaps: 2.95,
  },
};

const PF_FR = [...Array(9)].map((_, k) => (1 - Math.cos(Math.PI * (k + 1) / 10)) / 2);
// Catmull-Rom resample of station arrays (keeps the measured stations, adds `sub` in between)
function pfResample(st, sub = 1) {
  if (sub < 1) return st;
  const out = [];
  for (let i = 0; i < st.length - 1; i++) {
    const p0 = st[Math.max(i - 1, 0)], p1 = st[i], p2 = st[i + 1], p3 = st[Math.min(i + 2, st.length - 1)];
    out.push(p1);
    for (let k = 1; k <= sub; k++) {
      const t = k / (sub + 1), t2 = t * t, t3 = t2 * t;
      out.push(p1.map((_, j) => Math.max(j >= 3 ? 0 : -1e9, .5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3))));
    }
  }
  out.push(st[st.length - 1]);
  return out;
}
// Loft through measured cross-section profiles. grow inflates every half-width/height (trim bands).
function pfLoft(st, { sub = 1, grow = 0 } = {}) {
  const S = pfResample(st, sub), R = 20, pos = [], idx = [];
  for (const s of S) {
    const [z, yb, yt] = s, cy = (yb + yt) / 2, hh = (yt - yb) / 2 + grow;
    const Y = f => cy + (f * 2 - 1) * hh;
    pos.push(0, Y(0), z);
    for (let k = 0; k < 9; k++) pos.push(s[3 + k] + grow, Y(PF_FR[k]), z);
    pos.push(0, Y(1), z);
    for (let k = 8; k >= 0; k--) pos.push(-s[3 + k] - grow, Y(PF_FR[k]), z);
  }
  for (let k = 0; k < S.length - 1; k++) for (let i = 0; i < R; i++) {
    const a = k * R + i, b = k * R + (i + 1) % R, c = (k + 1) * R + i, d = (k + 1) * R + (i + 1) % R;
    idx.push(a, c, b, b, c, d);
  }
  for (const [k, flip] of [[0, true], [S.length - 1, false]]) {
    const ci = pos.length / 3, s = S[k]; pos.push(0, (s[1] + s[2]) / 2, s[0]);
    for (let i = 0; i < R; i++) { const a = k * R + i, b = k * R + (i + 1) % R; flip ? idx.push(ci, a, b) : idx.push(ci, b, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return orient(g);
}
// fuselage station at z (linear between measured stations)
function pfAt(C, z) {
  const st = C.fus;
  let s = z >= st[0][0] ? st[0] : st[st.length - 1];
  for (let i = 0; i < st.length - 1; i++) if (z <= st[i][0] && z >= st[i + 1][0]) {
    const a = st[i], b = st[i + 1], f = (a[0] - z) / (a[0] - b[0] || 1);
    s = a.map((v, j) => v + (b[j] - v) * f); break;
  }
  return { z, yb: s[1], yt: s[2], w: Math.max(...s.slice(3)), st: s };
}
// lifting-surface section at span s ([s, le, chord, y, t] rows)
function pwAt(rows, s) {
  let r = rows[rows.length - 1];
  for (let i = 0; i < rows.length - 1; i++) if (s >= rows[i][0] && s <= rows[i + 1][0]) {
    const a = rows[i], b = rows[i + 1], f = (s - a[0]) / (b[0] - a[0] || 1);
    r = a.map((v, j) => v + (b[j] - v) * f); break;
  }
  return { s, le: r[1], chord: r[2], y: r[3], t: r[4] };
}
const pwSecs = (rows, f = {}) => rows.map(r => ({ s: r[0], le: r[1], chord: r[2], y: r[3], t: r[4], ...f }));
// tip of a planform: span and the section just inboard of the rounding
const pwSpan = rows => rows[rows.length - 1][0];

function buildProp(ac, parts, mats) {
  const C = PROP_CFG[ac.id];
  const T = parts;
  const groups = {};
  const info = { gunPorts: [], pylons: [], wingtips: [], nozzles: [], props: [], stacks: [], length: C.length, era: 'prop' };
  const cz = { z0: C.canopy[0][0], z1: C.canopy[C.canopy.length - 1][0] };
  const cTop = Math.max(...C.canopy.map(c => c[2]));
  const span = pwSpan(C.wing), W = C.wing;
  const wAt = s => pwAt(W, s);
  const rad = C.kind === 'radial';
  const spBack = C.spinner[C.spinner.length - 1][1];

  // CORE: fuselage, canopy, cockpit details
  {
    const B = new PartBuilder(mats); let gearRig = null;
    const fusG = pfLoft(C.fus, { sub: 1 });
    B.add('skin', fusG);
    // canopy glass: superellipse dome on the cockpit sill
    const cs = C.canopy.map(([z, base, top, w], i) => ({ z, y: base, w: Math.max(w, .03), ht: Math.max(top - base, .02), hb: .02, n: 2.3 }));
    B.add('glass', loft(pfResample(cs.map(c => [c.z, c.y, c.w, c.ht]), 1).map(([z, y, w, ht]) => ({ z, y, w, ht, hb: .02, n: 2.3 })), 20));
    // frames: windscreen bow and canopy hoops
    for (const fz of C.frames) {
      let c = cs[0];
      for (let i = 0; i < cs.length - 1; i++) if (fz <= cs[i].z && fz >= cs[i + 1].z) { const f = (cs[i].z - fz) / (cs[i].z - cs[i + 1].z); c = { y: cs[i].y + (cs[i + 1].y - cs[i].y) * f, w: cs[i].w + (cs[i + 1].w - cs[i].w) * f, ht: cs[i].ht + (cs[i + 1].ht - cs[i].ht) * f }; break; }
      const tr = new THREE.TorusGeometry(1, (C.frameR ?? .022) / Math.max(c.w, .1), 5, 16, Math.PI);
      tr.scale(c.w + .006, c.ht + .006, Math.max(c.w, .1)); tr.translate(0, c.y, fz);
      B.add('metal', tr);
    }
    // canopy sill rails
    for (const sx of [1, -1]) {
      const r = C.canopy.filter((_, i) => i % 2 === 0).map(([z, base, , w]) => ({ z, w: .016, ht: .016, hb: .016, x: sx * (w - .01), y: base + .01, n: 2 }));
      if (r.length > 1) B.add('metal', loft(r, 6));
    }
    // headrest, pilot helmet visible through glass
    const pz = cz.z0 + (cz.z1 - cz.z0) * .55, pf = pfAt(C, pz);
    B.add('dark', at(new THREE.SphereGeometry(.15, 10, 8), 0, cTop - .3, pz));
    B.add('trim', at(new THREE.SphereGeometry(.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, cTop - .27, pz));
    B.add('dark', at(box(.3, .3, .06), 0, pf.yt + .1, pz - .28));
    // fuselage trim band
    {
      const zb = C.fus[C.fus.length - 1][0] + (cz.z1 - C.fus[C.fus.length - 1][0]) * .42;
      const a = pfAt(C, zb + .25).st, b = pfAt(C, zb - .25).st;
      B.add('trim', pfLoft([a, b], { sub: 0, grow: .012 }));
    }
    if (C.scoopLip) { // belly radiator scoop: intake lip hanging below the wing, dark mouth
      const [zf, y, w, h] = C.scoopLip;
      B.add('skin', loft([{ z: zf, w, ht: h, hb: h, y, n: 2.6 }, { z: zf - .12, w: w + .02, ht: h + .02, hb: h + .02, y, n: 2.6 }, { z: zf - .5, w: w + .02, ht: h + .02, hb: h + .02, y, n: 2.6 }], 16));
      B.add('dark', at(new THREE.CircleGeometry(1, 16).scale(w - .03, h - .03, 1), 0, y, zf + .003));
    }
    if (C.rads) { // underwing radiators: bath with dark intake/outlet
      for (const sx of [1, -1]) {
        const R = C.rads, s = R.x, wy = wAt(s).y - wAt(s).t * wAt(s).chord * .45;
        B.add('skin', loft(R.st.map(([z, w, h]) => ({ z, w, ht: .04, hb: h, y: wy, x: sx * s, n: 2.6 })), 14));
        B.add('dark', at(new THREE.CircleGeometry(1, 14).scale(R.st[1][1] * .8, R.st[1][2] * .6, 1), sx * s, wy - R.st[1][2] * .5, R.st[0][0] + .005));
      }
    }
    if (C.dorsal) { // dorsal fin fillet
      const f0 = C.fin[0], top = pfAt(C, f0[1] + .9).yt;
      const fil = wing([{ s: top - .04, le: f0[1] + 1.4, chord: 1.6, t: .07, y: 0 }, { s: f0[0] + .35, le: f0[1] + .02, chord: .3, t: .06, y: 0 }], 6);
      fil.rotateZ(Math.PI / 2); B.add('skin', fil);
    }
    // retractable tail-dragger gear: mains under the wing just ahead of the leading edge (wide track, folding
    // inward), a small tail wheel folding aft. The prop must clear the runway in the three-point attitude.
    if (C.trike) { // tricycle gear: nose leg under the cowling, mains just aft of the CG, sits level
      const sm = 1.5, wm = wAt(sm), mz = wm.le - wm.chord * .42, nz = C.fus[0][0] - 1.4, fn = pfAt(C, nz), gm = -(C.bladeR + .25);
      const R = new RigBuilder(mats);
      const legs = [{ x: 0, y: fn.yb + .05, z: nz, r: .2, w: .12, fold: V3(-1, 0, 0), gy: gm }];
      for (const sx of [1, -1]) legs.push({ x: sx * sm, y: wm.y, z: mz, r: .3, w: .18, fold: V3(0, 0, -sx), side: sx, brace: .4, gy: gm });
      rigGear(R, { gy: gm, legs });
      info.anim = { gear: true, propOnly: true };
      info.gearH = -gm; info.gearPitch = 0;
      gearRig = R;
    } else {
      const tz = C.fin[0][1] - C.fin[0][2] * .35, ft = pfAt(C, tz), sm = Math.min(1.8, span * .3), wm = wAt(sm), mz = wm.le + .15;
      const gm = -(C.bladeR + .3), gt = ft.yb - .32, th = Math.atan2(gt - gm, mz - tz);
      const R = new RigBuilder(mats);
      const legs = [{ x: 0, y: ft.yb + .05, z: tz, r: .14, w: .1, fold: V3(1, 0, 0), gy: gt, brace: -.3 }];
      for (const sx of [1, -1]) legs.push({ x: sx * sm, y: wm.y, z: mz, r: .36, w: .2, fold: V3(0, 0, -sx), side: sx, brace: .45, gy: gm });
      rigGear(R, { gy: gm, legs });
      info.anim = { gear: true, propOnly: true };
      info.gearH = -(gm * Math.cos(th) + mz * Math.sin(th)); info.gearPitch = th;
      gearRig = R;
    }
    { // fuselage markings: code letters and squadron emblem
      const S = new Stamper(B), P = palette(ac.id, mats), up = V3(0, 1, 0);
      const zA = cz.z1 - .85, zB = cz.z1 - 1.95, yA = pfAt(C, zA), yB = pfAt(C, zB);
      for (const sx of [1, -1]) {
        if (P.mk.emblem !== 'none') S.stamp(fusG, P.mk.emblem, V3(sx * 6, (yA.yt + yA.yb) / 2 + .05, zA), V3(-sx, 0, 0), up, Math.min(.62, (yA.yt - yA.yb) * .55), P.mk.nat ? P.natTint : P.team);
        S.text(fusG, P.mk.code, V3(sx * 6, (yB.yt + yB.yb) / 2 + .03, zB), V3(-sx, 0, 0), up, Math.min(.42, (yB.yt - yB.yb) * .45), P.ink, { spacing: .7 });
        S.stamp(fusG, 'NOPUSH', V3(sx * 6, (yB.yt + yB.yb) / 2 - .2, zB - .9), V3(-sx, 0, 0), up, .09, P.ink);
        if (P.mk.shark) { // nose art on the cowling, just behind the spinner
          const zs = C.fus[0][0] - .9, yS = pfAt(C, zs), hs = Math.min(.8, (yS.yt - yS.yb) * .55), ys = yS.yb + (yS.yt - yS.yb) * .32;
          S.stamp(fusG, 'shark', V3(sx * 6, ys, zs), V3(-sx, 0, 0), up, hs, MOUTH, { flip: sx < 0 });
          S.stamp(fusG, 'teeth', V3(sx * 6, ys, zs), V3(-sx, 0, 0), up, hs, P.white, { flip: sx < 0 });
        }
      }
    }
    groups.core = B.build('core');
    { const rg = gearRig?.build(); if (rg) groups.core.add(rg); }
    info.cockpit = new THREE.Vector3(0, cTop - .15, pz);
  }

  // ENGINE: cowling details, exhausts (the spinner and blades live in the propeller group)
  {
    const B = new PartBuilder(mats);
    const t = T.engine;
    const nose = C.fus[0], nz = nose[0], nr = Math.max(...nose.slice(3));
    if (rad) {
      // radial: dark cowl mouth, cylinder heads, cowl-flap ring
      const ny = (nose[1] + nose[2]) / 2, nh = (nose[2] - nose[1]) / 2;
      B.add('dark', at(new THREE.CircleGeometry(1, 28).scale(nr * .93, nh * .93, 1), 0, ny, nz + .005));
      const cyls = 7 + t * 2;
      for (let i = 0; i < cyls; i++) {
        const a = i / cyls * Math.PI * 2 + .2;
        B.add('metal', at(cyl(.075, .065, .2, 8), Math.cos(a) * nr * .62, ny + Math.sin(a) * nh * .62, nz - .06));
      }
      B.add('metal', at(cyl(.18, .2, .1, 16), 0, ny, nz - .03));
      const cf = C.cowlFlaps ?? nz - .75, s1 = pfAt(C, cf).st, s0 = pfAt(C, cf + .12).st;
      B.add(t >= 1 ? 'trim' : 'skin', pfLoft([s0, s1], { sub: 0, grow: .012 }));
      // exhaust stubs under the cowl rear
      for (const sx of [1, -1]) for (let k = 0; k < 2 + t; k++) {
        const z = cf - .05 - k * .14, f = pfAt(C, z), y = f.yb * .45 + k * .02;
        B.add('metal', at(cyl(.05, .045, .26, 6), sx * (f.w * .86), y, z, 0, 0, 0));
        info.stacks.push(new THREE.Vector3(sx * f.w * .86, y, z - .15));
      }
    } else {
      const E = C.exh, stacks = C.stacks ?? 6;
      for (const sx of [1, -1]) for (let k = 0; k < stacks; k++) {
        const z = E.z0 - .08 - k * ((E.z0 - E.z1 - .16) / (stacks - 1)), y = (E.y0 + E.y1) / 2;
        const g = cyl(.05, .065, .2, 6); g.rotateZ(Math.PI / 2); g.rotateY(sx * .35);
        B.add(t >= 2 ? 'chrome' : 'metal', at(g, sx * (E.x - .04), y, z));
        B.add('hot', at(new THREE.CircleGeometry(.04, 6).rotateY(sx * Math.PI / 2), sx * (E.x + .045), y, z));
        info.stacks.push(new THREE.Vector3(sx * (E.x + .06), y, z));
      }
      // exhaust shroud strip and carb intake under the spinner
      for (const sx of [1, -1]) B.add('dark', loft([{ z: E.z0 + .02, w: .02, ht: .07, hb: .07, x: sx * (E.x - .07), y: (E.y0 + E.y1) / 2, n: 2 }, { z: E.z1 - .02, w: .02, ht: .07, hb: .07, x: sx * (E.x - .07), y: (E.y0 + E.y1) / 2, n: 2 }], 8));
      if (C.chin) B.add('dark', at(new THREE.CircleGeometry(1, 12).scale(C.chin[1], C.chin[2], 1), 0, C.chin[0], C.chin[3]));
      if (t >= 1) { const a = pfAt(C, nz - .02).st, b = pfAt(C, nz - .45).st; B.add('trim', pfLoft([a, b], { sub: 0, grow: .01 })); }
    }
    groups.engine = B.build('engine');
  }

  // PROPELLER: spinner + blades, spun by battle.js / hangar.js around local Z
  {
    const spinner = new PartBuilder(mats);
    const tp = T.propeller;
    const prof = C.spinner.map(([r, z]) => [r, z - spBack]).reverse();
    prof.unshift([prof[0][0] * .96, -.04]);
    spinner.add(tp >= 2 ? 'accent' : 'trim', lathe(prof, 20));
    const blades = (C.blades ?? 3) + (tp >= 2 ? 1 : 0);
    const L = C.bladeR, bz = C.bladeZ - spBack;
    for (let i = 0; i < blades; i++) {
      const bw = (C.bladeW ?? .24) * (tp >= 1 ? 1.12 : 1);
      const sec = [{ s: .12, le: bz + bw * .5, chord: bw * .55, t: .3 }, { s: L * .3, le: bz + bw * .55, chord: bw, t: .14 },
        { s: L * .7, le: bz + bw * .5, chord: bw * .95, t: .09 }, { s: L * .93, le: bz + bw * .4, chord: bw * .7, t: .08 }, { s: L, le: bz + bw * .2, chord: bw * .3, t: .08 }];
      const bl = wing(sec, 6);
      bl.translate(0, 0, -bz); bl.rotateY(-0.3); bl.translate(0, 0, bz);
      bl.rotateZ(i / blades * Math.PI * 2);
      spinner.add('dark', bl);
      const tip = wing(sec.slice(-2).map((q, j) => ({ ...q, s: j ? q.s + .005 : L * .9, chord: q.chord * 1.02, t: q.t * 1.1 })), 5);
      tip.translate(0, 0, -bz); tip.rotateY(-0.3); tip.translate(0, 0, bz); tip.rotateZ(i / blades * Math.PI * 2);
      spinner.add('accent', tip);
    }
    const prop = spinner.build('prop');
    const disc = new THREE.Mesh(new THREE.CircleGeometry(L + .05, 40), mats.propDisc);
    disc.position.z = bz; disc.userData.disc = true; disc.renderOrder = 5;
    prop.add(disc);
    prop.position.set(0, 0, spBack);
    prop.userData.dynamic = true;
    const pg = new THREE.Group(); pg.name = 'propeller'; pg.add(prop);
    groups.propeller = pg;
    info.props.push(prop);
  }

  // WINGS
  {
    const B = new PartBuilder(mats);
    const t = T.wings;
    const wgs = both(wing(pwSecs(W)));
    B.add('skin', wgs);
    const tip = W[W.length - 1], tipY = tip[3], tipZ = tip[1] - tip[2] * .5;
    // flaps + aileron hinge strips along the trailing edge
    const strip = (s0, s1, d) => wing([s0, (s0 + s1) / 2, s1].map(s => { const q = wAt(s); return { s, le: q.le - q.chord + d, chord: d * .9, t: .05, y: q.y - q.t * q.chord * .12 }; }), 4);
    B.add('metal', both(strip(W[1][0] + .1, span * .52, .38)));
    B.add('metal', both(strip(span * .54, span * .9, .32)));
    navLights(B, span + .02, tipY, tipZ);
    info.wingtips.push(new THREE.Vector3(span, tipY, tipZ), new THREE.Vector3(-span, tipY, tipZ));
    if (t >= 1) { // colored wingtips & landing light
      const tipRows = W.filter(r => r[0] >= span - .55);
      const tipG = wing(pwSecs([[span - .55, ...Object.values(wAt(span - .55)).slice(1)], ...tipRows]).map(s => ({ ...s, t: s.t * 1.08, chord: s.chord * 1.01, le: s.le + .003 })));
      B.add('trim', both(tipG));
      const q = wAt(span * .55);
      B.add('navW', at(new THREE.SphereGeometry(.08, 8, 6), span * .55, q.y - .02, q.le - .05));
    }
    if (t >= 2) { // wing fences + leading-edge cuffs
      for (const sx of [1, -1]) for (const f of [.4, .62]) {
        const q = wAt(span * f);
        B.add('accent', at(box(.02, .14, q.chord * .7), sx * span * f, q.y + q.t * q.chord * .45 + .05, q.le - q.chord * .35));
      }
      B.add('accent', both(wing([.35, .45, .55, .65].map(f => { const q = wAt(span * f); return { s: span * f, le: q.le + .012, chord: q.chord * .2, t: q.t * 4.2, y: q.y }; }), 6)));
    }
    { // upper-wing emblems
      const S = new Stamper(B), P = palette(ac.id, mats);
      const q = wAt(span * .66);
      if (P.mk.emblem !== 'none') wgs.forEach((g, i) => S.stamp(g, P.mk.emblem, V3((i ? -1 : 1) * span * .66, q.y + 6, q.le - q.chord * .5), V3(0, -1, 0), V3(0, 0, 1), Math.min(q.chord * .72, 1.1), P.mk.nat ? P.natTint : P.team));
    }
    groups.wings = B.build('wings');
  }

  // GUNS
  {
    const B = new PartBuilder(mats);
    const t = T.guns;
    const guns = 2 + t, g0 = C.guns ?? 2.0;
    for (const sx of [1, -1]) for (let k = 0; k < guns; k++) {
      const s = g0 + k * .3, cannon = (t >= 2 || C.cannon) && k === 0, q = wAt(s), le = q.le, y = q.y;
      B.add(cannon ? 'chrome' : 'metal', at(cyl(cannon ? .06 : .035, cannon ? .05 : .03, cannon ? .9 : .5, 8), sx * s, y, le + (cannon ? .36 : .18)));
      if (cannon) B.add('metal', at(cyl(.07, .07, .12, 8), sx * s, y, le + .7));
      B.add('dark', at(cyl(.02, .02, .02, 6), sx * s, y, le + (cannon ? .82 : .44)));
      info.gunPorts.push(new THREE.Vector3(sx * s, y, le + .5));
    }
    groups.guns = B.build('guns');
  }

  // ORDNANCE: rockets on rails
  {
    const B = new PartBuilder(mats);
    const t = T.ordnance;
    for (let k = 0; k <= t; k++) for (const sx of [1, -1]) { // pair k = slots 2k (+x), 2k+1 (weapons.js)
      const s = span * .5 + k * .45, q = wAt(s), le = q.le - q.chord * .25, y = q.y - q.t * q.chord * .5 - .12;
      if (T.load?.[k] === 'bomb') { // bomb on a rack under the wing
        B.add('metal', at(box(.05, .12, .5), sx * s, y + .06, le - .5));
        const bz = le - .55, by = y - .14;
        B.add('trim', at(lathe([[.001, .55], [.1, .42], [.14, .15], [.14, -.2], [.06, -.5]], 10), sx * s, by, bz));
        for (let f = 0; f < 4; f++) B.add('metal', at(box(.012, .26, .18).translate(0, .1, -.42).rotateZ(f * Math.PI / 2 + Math.PI / 4), sx * s, by, bz));
        info.pylons.push(new THREE.Vector3(sx * s, by, bz));
        continue;
      }
      if (t >= 2) B.add('metal', at(box(.04, .1, .3), sx * s, y + .08, le - .3));
      else B.add('metal', at(box(.04, .1, .9), sx * s, y + .08, le - .5));
      const r = missileGeo(1.3, .065).map(g => at(g, sx * s, y - .03, le - .35));
      B.add('accent', r[0]); B.add('metal', r.slice(1));
      info.pylons.push(new THREE.Vector3(sx * s, y - .05, le - .3));
    }
    groups.ordnance = B.build('ordnance');
  }

  // AIRFRAME: tail feathers
  {
    const B = new PartBuilder(mats);
    const H = C.hstab, F = C.fin, t = T.airframe;
    const finSecs = F.map(([y, le, chord]) => ({ s: y, le, chord, t: C.finT ?? .1, y: 0 }));
    const finTop = F[F.length - 1][0], root = F[0];
    if (t >= 1) { // fin and stabiliser leading-edge reinforcement
      const e = wing(finSecs.slice(0, -1).map(q => ({ ...q, le: q.le + .008, chord: q.chord * .16, t: q.t * 4.2 })), 6); e.rotateZ(Math.PI / 2); B.add('chrome', e);
    }
    if (t >= 2) for (const sx of [1, -1]) { const z = root[1] - root[2] * .2, f = pfAt(C, z + .4); B.add('metal', at(box(.02, .3, 1.4), sx * (f.w + .01), (f.yt + f.yb) / 2, z + .4)); }
    B.add('skin', both(wing(pwSecs(H))));
    const fin = wing(finSecs); fin.rotateZ(Math.PI / 2);
    B.add('skin', fin);
    { // fin number
      const S = new Stamper(B), P = palette(ac.id, mats);
      const h = root[0] + (finTop - root[0]) * .45, q = F.reduce((a, r) => (Math.abs(r[0] - h) < Math.abs(a[0] - h) ? r : a));
      for (const sx of [1, -1]) S.text(fin, P.mk.modex, V3(sx * 5, h, q[1] - q[2] * .45), V3(-sx, 0, 0), V3(0, 1, 0), .3, P.ink, { spacing: .62 });
      if (P.mk.fin === 'flag') { // national flag high on the fin
        const hf = root[0] + (finTop - root[0]) * .78, qf = F.reduce((a, r) => (Math.abs(r[0] - hf) < Math.abs(a[0] - hf) ? r : a));
        for (const sx of [1, -1]) S.stamp(fin, 'flag_' + (P.mk.nation ?? 'us'), V3(sx * 5, hf, qf[1] - qf[2] * .5), V3(-sx, 0, 0), V3(0, 1, 0), Math.min(.4, qf[2] * .32), P.natTint);
      }
    }
    // rudder tip band in trim color
    const band = wing(finSecs.filter(q => q.s >= finTop - .32).map(q => ({ ...q, chord: q.chord * 1.01 + .01, le: q.le + .005, t: q.t * 1.06 })), 6);
    band.rotateZ(Math.PI / 2);
    B.add('trim', band);
    const tz = Math.min(...F.map(r => r[1] - r[2]));
    B.add('navW', at(new THREE.SphereGeometry(.05, 6, 4), 0, root[0] + .3, tz - .04));
    groups.airframe = B.build('airframe');
  }

  // ARMOUR
  {
    const B = new PartBuilder(mats);
    const t = T.armor;
    if (t >= 1) { // armour plate behind the seat + spine strake
      const f = pfAt(C, cz.z1);
      B.add('metal', at(box(.46, .36, .05), 0, f.yt + .14, cz.z1 + .35));
      const z0 = cz.z1 - .1, z1 = C.fin[0][1] + .3, t0 = pfAt(C, z0).yt, t1 = pfAt(C, z1).yt;
      const sp = wing([{ s: t0 - .03, le: z0, chord: z0 - z1, t: .05, y: 0 }, { s: Math.max(t0, t1) + .06, le: z0 - .2, chord: z0 - z1 - .3, t: .04, y: 0 }], 4);
      sp.rotateZ(Math.PI / 2); B.add('skin', sp);
    }
    if (t >= 2) for (const sx of [1, -1]) { // armoured cowl side panels
      const z = C.fus[0][0] - 1.0, f = pfAt(C, z);
      B.add('metal', at(box(.03, (f.yt - f.yb) * .45, 1.1), sx * (f.w + .02), (f.yt + f.yb) / 2 - .05, z));
    }
    groups.armor = B.build('armor');
  }

  // FUEL: drop tanks
  {
    const B = new PartBuilder(mats);
    const t = T.fuel;
    const r0 = wAt(.3), cy = pfAt(C, r0.le - r0.chord * .45).yb;
    if (t === 1) { // belly tank
      const z = r0.le - r0.chord * .45, y = Math.min(cy, r0.y - r0.t * r0.chord * .5) - .38;
      B.add('accent', at(lathe([[.01, 1.2], [.15, 1.0], [.25, .6], [.27, 0], [.25, -.7], [.12, -1.3], [.01, -1.4]], 14), 0, y, z));
      B.add('metal', at(box(.06, .26, .6), 0, y + .3, z));
    }
    if (t >= 2) for (const sx of [1, -1]) {
      const s = 1.45, q = wAt(s), y = q.y - q.t * q.chord * .5 - .32;
      B.add('accent', at(lathe([[.01, 1.0], [.12, .85], [.2, .5], [.22, 0], [.2, -.6], [.1, -1.1], [.01, -1.2]], 14), sx * s, y, q.le - q.chord * .4));
      B.add('metal', at(box(.05, .18, .5), sx * s, y + .22, q.le - q.chord * .4));
    }
    groups.fuel = B.build('fuel');
  }

  // AVIONICS
  {
    const B = new PartBuilder(mats);
    const t = T.sight;
    const az = cz.z1 - .45, at0 = pfAt(C, az).yt;
    antenna(B, 0, at0 - .02, az, .5);
    const pq = wAt(span * .72);
    pitot(B, -span * .72, pq.y - pq.t * pq.chord * .5, pq.le - .2, .6);
    if (t >= 1) {
      // aerial wire mast to fin + reflector gunsight
      const fz = C.fin[C.fin.length - 2][1] - .1, fy = C.fin[C.fin.length - 2][0];
      const a = new THREE.Vector3(0, at0 + .45, az - .1), b = new THREE.Vector3(0, fy, fz);
      const wire = cyl(.008, .008, a.distanceTo(b), 4); wire.lookAt(new THREE.Vector3().subVectors(a, b)); wire.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      B.add('chrome', wire);
      const gz = cz.z0 - (cz.z0 - cz.z1) * .22, gy = pfAt(C, gz).yt;
      B.add('glass', at(box(.16, .12, .01), 0, gy + .16, gz));
      B.add('metal', at(box(.12, .08, .22), 0, gy + .06, gz + .05));
    }
    if (t >= 2) { // gyro computing sight head
      const gz = cz.z0 - (cz.z0 - cz.z1) * .22, gy = pfAt(C, gz).yt;
      B.add('chrome', at(new THREE.SphereGeometry(.07, 10, 8), 0, gy + .12, gz + .1));
      B.add('navG', at(box(.1, .01, .01), 0, gy + .23, gz));
    }
    groups.sight = B.build('sight');
  }

  // RADAR
  {
    const B = new PartBuilder(mats);
    const t = T.radar;
    const tailZ = C.fus[C.fus.length - 1][0], tf = pfAt(C, tailZ + .6);
    if (t >= 1) for (const sx of [1, -1]) { // tail-warning receiver rods
      B.add('chrome', at(cyl(.012, .012, .5, 4), sx * .1, (tf.yt + tf.yb) / 2, tailZ + .2));
      B.add('navR', at(new THREE.SphereGeometry(.03, 6, 4), sx * .1, (tf.yt + tf.yb) / 2, tailZ - .05));
    }
    if (t >= 2) { // radar pod under the right wing
      const s = span * .62, q = wAt(s), y = q.y - q.t * q.chord * .5 - .25;
      B.add('skin', at(lathe([[.01, .7], [.22, .45], [.24, 0], [.18, -.5], [.05, -.75]], 16), -s, y, q.le - .55));
      B.add('dark', at(new THREE.SphereGeometry(.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), -s, y, q.le + .13));
      const bz = cz.z1 - 1.2;
      B.add('navW', at(new THREE.SphereGeometry(.04, 6, 4), 0, pfAt(C, bz).yb - .02, bz));
    }
    groups.radar = B.build('radar');
  }

  // COUNTERMEASURES
  {
    const B = new PartBuilder(mats);
    const t = T.cm, z = (cz.z1 + C.fin[0][1]) / 2, f = pfAt(C, z);
    if (t >= 1) { // chaff dispenser under the rear fuselage
      B.add('metal', at(box(.3, .12, .6), 0, f.yb + .02, z));
      for (let i = 0; i < 4; i++) B.add('dark', at(box(.05, .02, .05), -.09 + i * .06, f.yb - .045, z));
    }
    if (t >= 2) for (const sx of [1, -1]) { // smoke canisters
      B.add('trim', at(lathe([[.01, .35], [.08, .28], [.09, 0], [.09, -.3], [.06, -.35]], 10), sx * f.w * .6, f.yb + .05, z - .9));
    }
    groups.cm = B.build('cm');
  }
  return { groups, info };
}

// ---------- Jet-era airframes ----------
// Planform helper: panel from s0 to s1 with the root leading edge at le0, LE sweep
// and TE sweep in degrees (negative TE = forward-swept) and tip chord c1.
function pan(s0, s1, le0, leDeg, c1, teDeg = 0, extra = {}) {
  const le1 = le0 - (s1 - s0) * Math.tan(leDeg * D), te1 = le1 - c1, te0 = te1 + (s1 - s0) * Math.tan(teDeg * D);
  return { s0, s1, le0, le1, c0: le0 - te0, c1, ...extra };
}
const fin = (x, y, cant, s1, le0, leDeg, c1, teDeg = 0, extra = {}) => ({ x, y, cant, ...pan(0, s1, le0, leDeg, c1, teDeg), ...extra });
const ch = (o) => ({ nx: 2.6, ny: 1.0, nyb: 1.6, ...o }); // chined / blended body station

// Jet-era airframes. Stations and planforms follow published dimensions
// (see per-jet notes); fus[0..2] is the radome, fus[7] the aft belly.
const JET_CFG = {
  // F-16C: L 15.06, span 9.96 w/ tip rails, LE 40. Likeness pass (FG F-16 model + photos): slim
  // chined forebody, tall long bubble canopy, chin intake flush under the body, flat aft strakes
  // carrying the stabs and speedbrakes, short tail cone, big fin set far aft.
  lance: {
    length: 15.06,
    fus: [
      { z: 7.5, w: .03, ht: .03, hb: .03, y: -.12 }, { z: 6.8, w: .25, ht: .23, hb: .24, y: -.09 }, { z: 5.9, w: .46, ht: .36, hb: .36, y: -.02, nx: 2.2 },
      ch({ z: 4.6, w: .74, ht: .42, hb: .35, nx: 2.2, ny: 1.4, nyb: 1.5 }), ch({ z: 3.0, w: 1.0, ht: .46, hb: .38, nx: 2.4, ny: .95, nyb: 1.6 }), ch({ z: 1.6, w: 1.42, ht: .52, hb: .5, ny: .85, nyb: 2 }),
      ch({ z: .2, w: 1.2, ht: .56, hb: .88, nx: 3, ny: 1.2, nyb: 3.5 }), ch({ z: -1.8, w: .98, ht: .6, hb: .84, nx: 3, ny: 1.3, nyb: 3.5 }), { z: -3.5, w: .82, ht: .6, hb: .74, nx: 2.6, ny: 1.8, nyb: 2.6 },
      { z: -4.6, w: .64, ht: .6, hb: .62 }, { z: -5.1, w: .56, ht: .55, hb: .55, n: 2 },
    ],
    canopy: { z0: 5.3, z1: 1.5, y: .62, w: .4, h: .56, hb: .32, n: 2.2, p: 1.1, q: .5, frames: [.86] },
    engines: [{ x: 0, y: 0, z: -5.1, r: .53 }],
    inlets: [{ center: true, rake: [-.55, 0], chev: .9, st: [
      { z: 3.3, w: .8, ht: .3, hb: .36, y: -.58, n: 2.6 }, { z: 2.6, w: .8, ht: .32, hb: .36, y: -.58, n: 2.6 }, { z: 1.0, w: .76, ht: .36, hb: .34, y: -.56, n: 2.8 },
      { z: -.5, w: .7, ht: .36, hb: .32, y: -.55, n: 3 }, { z: -2.0, w: .55, ht: .3, hb: .2, y: -.5 }, { z: -3.0, w: .2, ht: .1, hb: .05, y: -.4 }] }],
    extra: [{ mirror: true, st: [ // flat aft strakes beside the engine bay, ending in the split speedbrakes
      { z: -.9, x: .95, y: -.03, w: .05, ht: .03, hb: .04 }, { z: -2.0, x: 1.0, y: -.03, w: .34, ht: .06, hb: .09, n: 3 }, { z: -4.6, x: .95, y: -.03, w: .34, ht: .07, hb: .09, n: 3 },
      { z: -5.7, x: .88, y: -.03, w: .26, ht: .09, hb: .09, n: 3 }, { z: -5.95, x: .86, y: -.03, w: .06, ht: .04, hb: .04 }] },
      { st: [{ z: -1.4, y: .7, w: .03, ht: .02, hb: .02 }, { z: -3.0, y: .7, w: .1, ht: .3, hb: .05 }, { z: -3.6, y: .7, w: .1, ht: .4, hb: .05 }] }], // dorsal fin fillet
    wing: { y: -.05, ...pan(.7, 4.72, 1.56, 40, 1.0, 0) },
    lerx: null,
    hstab: { y: -.05, anh: -10 * D, ...pan(.95, 2.79, -3.7, 40, .85, 0) },
    tails: [fin(0, .75, 0, 2.6, -2.8, 46, 1.1, 7.7)],
    ventral: { x: .52, y: -.72, s1: .6, le0: -2.5, le1: -2.9, c0: 1.3, c1: .8, splay: .3 },
    pylonsAt: [[4.72, -.05, -1.95, 'tip'], [3.55, -.2, -1.2], [2.5, -.25, -.6]],
    spine: [{ z: 2.4, w: .2, ht: .3, hb: .1, y: .42 }, { z: 1.4, w: .38, ht: .44, hb: .1, y: .42 }, { z: .6, w: .5, ht: .32, hb: .1, y: .42 }, { z: -1.8, w: .55, ht: .3, hb: .1, y: .42 }, { z: -3.6, w: .42, ht: .2, hb: .1, y: .42 }, { z: -5.0, w: .25, ht: .08, hb: .08, y: .45 }],
    gunX: .8, gunY: .2, gunZ: 2.4, cftX: .85, cft: [.42, .8, -3.8], tank: { y: -1.45, z: -.3 }, pod: [.62, -1.05, 1.5], irst: [.22, .4, 5.6],
  },
  // Su-27: L 21.94, span 14.7, LE 42. Likeness pass (FG Su-27SK model + photos): big blunt radome,
  // bubble canopy far forward on a high forebody, long hump sloping down to a low flat centre
  // body, box intakes raked back at the lower lip, nacelles close under the LERX, short nozzles
  // well ahead of the long stinger, booms ending at the stab trailing edge.
  borei: {
    length: 21.9,
    fus: [
      { z: 11.65, w: .03, ht: .03, hb: .03, y: -.4 }, { z: 10.5, w: .46, ht: .46, hb: .5, y: -.25 }, { z: 8.6, w: .7, ht: .66, hb: .62, y: -.05 },
      { z: 7.0, w: .88, ht: .7, hb: .56, y: -.02, ny: 1.8 }, ch({ z: 5.4, w: 1.12, ht: .72, hb: .46, nx: 2.2, ny: 1.4, nyb: 1.6 }), ch({ z: 3.4, w: 1.55, ht: .8, hb: .4, nx: 2.6, ny: .7, nyb: 2.2 }),
      ch({ z: 1.0, w: 2.3, ht: .68, hb: .4, nx: 3, ny: .65, nyb: 3 }), ch({ z: -2.5, w: 2.1, ht: .36, hb: .42, nx: 3.4, nyb: 3 }), ch({ z: -6.0, w: .8, ht: .32, hb: .45, y: -.1, nx: 2.4, nyb: 2.4 }),
      { z: -8.2, w: .45, ht: .31, hb: .31, y: -.28 }, { z: -10.3, w: .1, ht: .08, hb: .08, y: -.35 },
    ],
    canopy: { z0: 8.1, z1: 4.8, y: .72, w: .5, h: .6, hb: .3, p: .7, q: .55, frames: [.3, .62] },
    engines: [{ x: 1.1, y: -.6, z: -6.75, r: .56 }, { x: -1.1, y: -.6, z: -6.75, r: .56 }],
    inlets: [{ rake: [1.4, 0], face: .86, chev: 1, st: [
      { z: 1.9, x: 1.2, y: -.82, w: .54, ht: .46, hb: .46, n: 4.5 }, { z: 1.0, x: 1.2, y: -.82, w: .55, ht: .47, hb: .47, n: 4 }, { z: -2, x: 1.18, y: -.8, w: .54, ht: .48, hb: .48, n: 3.2 },
      { z: -4.5, x: 1.12, y: -.66, w: .54, ht: .62, hb: .52, n: 2.6 }, { z: -6.2, x: 1.1, y: -.6, w: .6, ht: .6, hb: .58, n: 2.2 }, { z: -6.75, x: 1.1, y: -.6, w: .58, ht: .58, hb: .58, n: 2 }] }],
    extra: [{ mirror: true, st: [{ z: -1.0, x: 1.9, y: -.08, w: .05, ht: .04, hb: .05 }, { z: -2.5, x: 1.9, y: -.08, w: .42, ht: .1, hb: .18, n: 3 }, { z: -7.0, x: 1.92, y: -.1, w: .42, ht: .1, hb: .2, n: 3 }, { z: -7.9, x: 1.98, y: -.12, w: .22, ht: .08, hb: .12, n: 3 }, { z: -8.25, x: 2.0, y: -.12, w: .04, ht: .03, hb: .03 }] }], // flat tail booms beside the nacelles
    wing: { y: .02, ...pan(2.0, 7.15, 1.48, 42, 1.4, 3.5) },
    lerx: null,
    hstab: { y: -.3, anh: -10 * D, ...pan(2.3, 4.95, -4.85, 44.5, .85, 0) },
    tails: [fin(2.12, .15, 0, 3.2, -3.0, 40, .65, -2), fin(-2.12, .15, 0, 3.2, -3.0, 40, .65, -2)],
    ventral: { x: 2.08, y: -.3, s1: 1.25, le0: -4.0, le1: -4.45, c0: 1.6, c1: .9, splay: .05 },
    pylonsAt: [[7.15, .02, -3.9, 'tip'], [5.6, -.2, -2.6], [4.0, -.25, -1.6], [2.7, -.3, -1.0]],
    spine: [{ z: 5.6, w: .45, ht: .5, hb: .1, y: .72 }, { z: 4.0, w: .7, ht: .3, hb: .1, y: .7 }, { z: 2.0, w: .8, ht: .18, hb: .1, y: .68 }, { z: 0, w: .7, ht: .1, hb: .1, y: .5 }, { z: -2.5, w: .5, ht: .06, hb: .06, y: .25 }, { z: -5, w: .3, ht: .04, hb: .04, y: .1 }],
    gunX: -1.2, gunY: .45, gunZ: 2.6, cftX: 1.1, cft: [.42, .5, -4.0], tank: { y: -1.0, z: -1 }, pod: [1.12, -1.55, -.5], irst: [-.28, .62, 8.45],
  },
  // F-22A: L 18.92, span 13.56, LE 42 / TE -17, taper .17. Sections measured off a reference
  // model and photos: long chined nose, bubble canopy far forward, caret intakes with lips swept
  // back in both planes, flat broad body, 2D sawtooth nozzles between booms that carry the
  // stabs well aft, big fins canted 28.
  wraith: {
    length: 18.9, fusR: 40,
    fus: [
      { z: 9.46, w: .03, ht: .03, hb: .03, y: .03 }, ch({ z: 8.5, w: .42, ht: .3, hb: .41, y: .07, nx: 2, ny: 1.1, nyb: 1.2 }), ch({ z: 7.2, w: .74, ht: .55, hb: .72, y: .17, nx: 2, ny: 1.1, nyb: 1.3 }),
      { z: 5.5, w: .86, ht: .92, hb: .75, cy: .1, pts: [[0, .92], [.5, .85], [.79, .55], [.86, .22], [.5, -.4], [.17, -.72], [0, -.75]] },
      { z: 4.3, w: 1.03, ht: 1.0, hb: .8, cy: .1, pts: [[0, 1.0], [.55, .9], [.85, .66], [1.03, .36], [1.0, .2], [.7, -.4], [.25, -.78], [0, -.8]] },
      { z: 3.0, w: 1.87, ht: 1.12, hb: .88, cy: .1, pts: [[0, 1.12], [.45, 1.0], [1.25, .28], [1.87, .02], [1.15, -.82], [.4, -.86], [0, -.88]] },
      { z: 1.5, w: 1.95, ht: .92, hb: .95, cy: .1, pts: [[0, .92], [.39, .82], [1.95, .1], [1.84, -.04], [1.2, -.9], [0, -.95]] },
      { z: -1.0, w: 2.15, ht: .82, hb: .95, cy: .1, pts: [[0, .82], [.48, .74], [1.56, .28], [2.1, .2], [2.15, .06], [1.9, -.12], [1.5, -.55], [1.1, -.93], [0, -.95]] },
      { z: -3.5, w: 1.95, ht: .77, hb: .85, cy: .1, pts: [[0, .77], [.47, .73], [1.04, .42], [1.7, .22], [1.95, .08], [1.75, -.1], [1.22, -.78], [.4, -.85], [0, -.82]] },
      { z: -5.2, w: 1.85, ht: .64, hb: .62, cy: .1, pts: [[0, .62], [.5, .64], [.9, .52], [1.5, .3], [1.85, .1], [1.55, -.12], [1.0, -.6], [.4, -.62], [0, -.58]] },
      { z: -6.4, w: 1.4, ht: .5, hb: .4, cy: .1, pts: [[0, .5], [.5, .5], [1.05, .45], [1.3, .3], [1.4, .1], [1.2, -.2], [1.0, -.35], [.3, -.4], [0, -.35]] },
      { z: -6.5, w: 1.2, ht: .3, hb: .3, y: .1, n: 4 },
    ],
    canopy: { z0: 7.0, z1: 2.9, y: .82, w: .5, h: .7, p: .8, q: .75, frames: [], gold: true },
    engines: [{ x: .64, y: .08, z: -6.3, r: .38, box: true, saw: 3 }, { x: -.64, y: .08, z: -6.3, r: .38, box: true, saw: 3 }],
    inlets: [{ rake: [.95, -.3], face: .9, st: [
      { z: 4.35, x: 1.35, y: -.15, w: .5, ht: .45, hb: .65, cy: 0, full: true, pts: [[.58, .18], [-.3, .45], [-.32, -.7], [-.2, -.74]] },
      { z: 3.4, x: 1.35, y: -.15, w: .5, ht: .45, hb: .65, cy: 0, full: true, pts: [[.58, .18], [-.3, .45], [-.32, -.7], [-.2, -.74]] },
      { z: 2.0, x: 1.25, y: -.2, w: .35, ht: .35, hb: .4, n: 3 }, { z: 0, x: .9, y: -.2, w: .15, ht: .15, hb: .15 }] }],
    extra: [{ mirror: true, st: [{ z: -4.5, x: 1.55, y: .1, w: .05, ht: .05, hb: .05 }, { z: -5.5, x: 1.5, y: .12, w: .42, ht: .2, hb: .3, n: 3 }, { z: -7.6, x: 1.5, y: .15, w: .38, ht: .16, hb: .22, n: 3 },
      { z: -8.3, x: 1.5, y: .2, w: .2, ht: .08, hb: .1 }, { z: -8.6, x: 1.5, y: .22, w: .05, ht: .03, hb: .03 }] },
    { st: [{ z: -6.2, w: .2, ht: .15, hb: .15, y: .1 }, { z: -7.3, w: .14, ht: .1, hb: .1, y: .12 }, { z: -7.6, w: .04, ht: .03, hb: .03, y: .12 }] }],
    wing: { y: .12, ...pan(1.9, 6.7, 1.03, 42, 1.3, -17.5) },
    lerx: null,
    hstab: { y: .25, anh: 0, ...pan(1.4, 4.42, -4.9, 42, 1.4, 0) },
    tails: [fin(1.7, .72, -28 * D, 2.95, -3.75, 23.5, 1.5, -25), fin(-1.7, .72, 28 * D, 2.95, -3.75, 23.5, 1.5, -25)],
    ventral: false,
    pylonsAt: [[1.1, -.95, -.5, 'bay'], [.5, -.95, -1.3, 'bay'], [1.7, -.75, -2.6, 'bay']],
    // internal stores (replace pylonsAt for the missile slots): [x, y|null (belly), z, 'main'|'side', side-bay
    // outward normal nx, ny, stowed depth under the skin]; slot pairs in order: SRMs in the intake side bays, MRMs in the main bay
    bayAt: [[1.25, -.45, 1.0, 'side', .8, -.6, .23], [.24, null, -1.0, 'main'], [.52, null, -1.5, 'main'], [.78, null, -1.25, 'main']],
    spine: null,
    gunX: -1.4, gunY: .42, gunZ: 1.0, cftX: 1.2, cft: [.52, .5, -4.5], tank: { y: -1.45, z: -1 }, pod: [1.2, -1.05, 0], irst: [0, .64, 7.3],
  },
  // JF-17: L 14.93, span 9.45 w/ AAM, LE ~38. Likeness pass (photos, no 3-D ref available): big
  // DSI intakes hugging the fuselage under the rear canopy with the upper lip leading, slender
  // LERX from the intake top into the wing root, bubble canopy over a dorsal spine to the fin.
  thunder: {
    length: 14.9,
    fus: [
      { z: 7.45, w: .03, ht: .03, hb: .03, y: -.1 }, { z: 6.6, w: .28, ht: .28, hb: .27, y: -.07 }, { z: 5.3, w: .46, ht: .46, hb: .45, y: -.02 },
      { z: 4.2, w: .54, ht: .52, hb: .55 }, { z: 3.0, w: .6, ht: .55, hb: .6, ny: 1.8 }, ch({ z: 1.8, w: .8, ht: .55, hb: .62, y: .05, nx: 2.3, ny: 1.3, nyb: 2 }),
      ch({ z: .4, w: 1.05, ht: .62, hb: .66, y: .05, nyb: 2.4 }), ch({ z: -1.8, w: 1.05, ht: .6, hb: .66, y: .05, nyb: 2.4 }), ch({ z: -3.9, w: .88, ht: .52, hb: .62, y: .05, nx: 2.4, ny: 1.3, nyb: 2 }),
      { z: -5.6, w: .66, ht: .54, hb: .54 }, { z: -6.5, w: .54, ht: .5, hb: .5, n: 2 },
    ],
    canopy: { z0: 5.05, z1: 1.9, y: .56, w: .42, h: .6, hb: .22, p: .55, q: .6, frames: [.2, .78] },
    engines: [{ x: 0, y: 0, z: -6.5, r: .5 }],
    inlets: [{ rake: [.8, -.4], face: .8, bump: { x: .5, y: -.25, z: 2.95, rx: .14, ry: .3, rz: .8 }, st: [
      { z: 2.35, x: .8, y: -.38, w: .35, ht: .5, hb: .5, n: 3.2 }, { z: 1.6, x: .82, y: -.38, w: .37, ht: .5, hb: .5, n: 3 }, { z: -.4, x: .74, y: -.32, w: .37, ht: .45, hb: .45, n: 2.6 },
      { z: -3.0, x: .5, y: -.25, w: .3, ht: .32, hb: .32 }, { z: -4.5, x: .3, y: -.15, w: .12, ht: .12, hb: .12 }] }],
    extra: [{ st: [{ z: -4.6, y: .62, w: .03, ht: .03, hb: .03 }, { z: -5.0, y: .62, w: .13, ht: .13, hb: .13 }, { z: -6.8, y: .62, w: .13, ht: .13, hb: .13 }, { z: -7.15, y: .62, w: .05, ht: .05, hb: .05 }] }], // brake-chute fairing at the fin root
    wing: { y: .03, ...pan(.75, 4.3, .54, 38, 1.05, 0) },
    lerx: { s0: .5, s1: 1.35, le0: 4.0, le1: .2, c0: 3.9, c1: .45 },
    hstab: { y: -.15, anh: 0, ...pan(.55, 2.75, -4.0, 42, .8, 0) },
    tails: [fin(0, .6, 0, 2.55, -2.7, 50, 1.0, 5, { pod: [1.4, .13, -6.05] })],
    ventral: { x: .45, y: -.55, s1: .55, le0: -4.0, le1: -4.4, c0: 1.2, c1: .8, splay: .4 },
    pylonsAt: [[4.3, .03, -1.8, 'tip'], [3.3, -.15, -1.2], [2.3, -.2, -.6]],
    spine: [{ z: 2.6, w: .26, ht: .4, hb: .1, y: .45 }, { z: 1.4, w: .42, ht: .55, hb: .1, y: .45 }, { z: -.4, w: .52, ht: .5, hb: .1, y: .45 }, { z: -2.6, w: .52, ht: .44, hb: .1, y: .42 }, { z: -4.6, w: .42, ht: .3, hb: .1, y: .42 }, { z: -5.9, w: .26, ht: .12, hb: .1, y: .44 }],
    gunX: .5, gunY: -.6, gunZ: .8, cftX: .8, cft: [.45, .2, -3.6], tank: { y: -1.38, z: -.5 }, pod: [.55, -1.05, .5], irst: [.22, .42, 5.3],
  },
  // Rafale C: L 15.27, span 10.9, delta LE ~48. Likeness pass (open Rafale 3-D model + photos): drooped
  // nose, canards high on the intake shoulders, fin well aft with its root fairing past the short
  // twin nozzles, wing trailing edge further forward.
  rafale: {
    length: 15.3,
    fus: [
      { z: 7.65, w: .03, ht: .03, hb: .03, y: -.42 }, { z: 6.8, w: .26, ht: .24, hb: .24, y: -.36 }, { z: 5.6, w: .47, ht: .5, hb: .58, y: -.18 },
      { z: 4.5, w: .62, ht: .56, hb: .72, y: -.02, ny: 1.6 }, ch({ z: 3.2, w: .78, ht: .55, hb: .76, nx: 2.2, ny: 1.25, nyb: 1.8 }), ch({ z: 1.8, w: 1.0, ht: .6, hb: .8, nx: 2.4, ny: 1.1, nyb: 2 }),
      ch({ z: 0, w: 1.25, ht: .6, hb: .8, nx: 2.8, ny: 1.05, nyb: 2.2 }), ch({ z: -2.5, w: 1.2, ht: .55, hb: .8, nx: 2.8, ny: 1.05, nyb: 2.2 }), ch({ z: -4.0, w: 1.0, ht: .5, hb: .72, nx: 2.8, ny: 1.4, nyb: 2 }),
      { z: -5.2, w: 1.0, ht: .46, hb: .5, n: 2.6 }, { z: -5.4, w: .98, ht: .45, hb: .47, n: 2.6 },
    ],
    canopy: { z0: 5.25, z1: 1.7, y: .5, w: .44, h: .56, hb: .2, p: .97, q: .55, frames: [.22, .85] },
    engines: [{ x: .52, y: -.05, z: -5.4, r: .44 }, { x: -.52, y: -.05, z: -5.4, r: .44 }],
    extra: [{ st: [{ z: -4.2, y: .3, w: .2, ht: .2, hb: .2 }, { z: -6.7, y: .32, w: .2, ht: .2, hb: .14 }, { z: -7.4, y: .38, w: .05, ht: .05, hb: .05 }] }], // fin-root tail cone
    inlets: [{ rake: [-.4, 0], st: [
      { z: 2.3, x: .62, y: -.55, w: .38, ht: .4, hb: .42, n: 2.4 }, { z: 1.4, x: .64, y: -.55, w: .42, ht: .42, hb: .44, n: 2.4 }, { z: -1, x: .55, y: -.45, w: .42, ht: .4, hb: .38 },
      { z: -3.5, x: .4, y: -.3, w: .3, ht: .3, hb: .3 }, { z: -4.5, x: .3, y: -.2, w: .1, ht: .1, hb: .1 }] }],
    probe: [-.32, .5, 6.3, 5.0],
    wing: { y: -.25, ...pan(.9, 5.2, 1.05, 48, 1.3, 0) },
    lerx: null,
    canard: { y: .3, dih: 3 * D, s0: .85, s1: 2.3, le0: 2.85, le1: 1.1, c0: 1.75, c1: .55 },
    hstab: null,
    tails: [fin(0, .5, 0, 2.85, -3.3, 45, 1.25, 18, { pod: [1.1, .09, -6.75] })],
    ventral: false,
    pylonsAt: [[5.2, -.25, -4.3, 'tip'], [3.8, -.45, -3.3], [2.6, -.5, -2.3], [1.6, -.6, -1.8]],
    spine: [{ z: 2.4, w: .3, ht: .3, hb: .1, y: .45 }, { z: .6, w: .45, ht: .35, hb: .1, y: .42 }, { z: -2.5, w: .42, ht: .28, hb: .1, y: .4 }, { z: -5.2, w: .3, ht: .14, hb: .08, y: .42 }],
    gunX: -.95, gunY: -.15, gunZ: 1.0, cftX: .75, cft: [.45, .2, -3.8], tank: { y: -1.35, z: -1 }, pod: [.6, -1.1, -1.2], irst: [0, .46, 5.6],
  },
  // F-35A: L 15.67, span 10.67, LE 34 / TE -14. Sections measured off a reference model and
  // photos: tent-shaped top falling from the canopy to a chine at y~.2, flat belly, intakes
  // under the shoulders with forward-raked lips, DSI bump blended into the side, tail booms
  // carrying canted fins and stabs that overhang a short round nozzle.
  f35: {
    length: 15.7, fusR: 40,
    fus: [
      { z: 7.85, w: .03, ht: .03, hb: .03, y: .02 }, ch({ z: 7.0, w: .38, ht: .26, hb: .41, y: .09, nx: 2, ny: 1.1, nyb: 1.3 }), ch({ z: 6.0, w: .55, ht: .47, hb: .62, y: .17, nx: 2, ny: 1.15, nyb: 1.5 }),
      { z: 4.6, w: .78, ht: .71, hb: .51, cy: .15, pts: [[0, .71], [.39, .69], [.67, .28], [.78, .13], [.69, -.11], [.48, -.38], [.23, -.5], [0, -.51]] },
      { z: 3.35, w: .92, ht: .77, hb: .58, cy: .15, pts: [[0, .77], [.46, .74], [.83, .43], [.92, .17], [.86, -.09], [.61, -.43], [.28, -.56], [0, -.58]] },
      { z: 2.5, w: 1.58, ht: .88, hb: .65, cy: .15, pts: [[0, .88], [.33, .84], [.84, .53], [1.4, .43], [1.51, .33], [1.58, .17], [1.4, -.27], [1.18, -.54], [.56, -.56], [0, -.65]] },
      { z: 1.0, w: 1.66, ht: .95, hb: .7, cy: .15, pts: [[0, .98], [.28, .93], [1.07, .52], [1.38, .54], [1.49, .43], [1.66, .17], [1.41, -.45], [1.18, -.68], [.37, -.68], [0, -.7]] },
      { z: -1.6, w: 1.61, ht: .95, hb: .68, cy: .15, pts: [[0, .95], [.31, .9], [.62, .71], [1.04, .52], [1.71, .39], [2.14, .26], [2.18, .14], [2.09, .04], [1.61, -.32], [1.49, -.5], [.57, -.74], [0, -.77]] },
      { z: -3.2, w: 2.02, ht: .9, hb: .81, cy: .15, pts: [[0, .9], [.36, .83], [.77, .55], [1.54, .38], [2.02, .28], [2.06, .15], [1.92, .02], [1.63, -.18], [1.39, -.48], [.86, -.54], [.29, -.77], [0, -.81]] },
      { z: -4.3, w: 1.73, ht: .84, hb: .63, cy: .15, pts: [[0, .84], [.34, .77], [.77, .48], [1.34, .38], [1.68, .26], [1.73, .1], [1.56, -.11], [1.34, -.29], [.82, -.32], [.53, -.56], [0, -.63]] },
      { z: -4.9, w: 1.63, ht: .72, hb: .57, cy: .08, pts: [[0, .72], [.43, .61], [.67, .41], [.96, .34], [1.54, .27], [1.63, .09], [1.44, -.18], [.86, -.28], [.58, -.46], [0, -.57]] },
      { z: -5.05, w: .68, ht: .68, hb: .68, y: .08, n: 2 },
    ],
    canopy: { z0: 5.7, z1: 2.2, y: .64, w: .44, h: .6, p: .75, q: .8, frames: [.74], gold: true },
    engines: [{ x: 0, y: .08, z: -4.85, r: .62 }],
    inlets: [{ rake: [-.7, .35], face: .9, st: [
      { z: 3.4, x: 1.2, y: .03, w: .35, ht: .45, hb: .46, cy: 0, full: true, pts: [[.35, .14], [.2, .39], [-.32, .45], [-.28, -.46], [.16, -.34]] },
      { z: 2.8, x: 1.2, y: .03, w: .35, ht: .45, hb: .46, cy: 0, full: true, pts: [[.35, .14], [.2, .39], [-.32, .45], [-.28, -.46], [.16, -.34]] }, { z: 1.8, x: 1.15, y: .03, w: .3, ht: .32, hb: .35, n: 3 },
      { z: 0, x: .84, y: 0, w: .2, ht: .2, hb: .2 }] }],
    extra: [{ mirror: true, st: [{ z: -3.6, x: 1.45, y: .1, w: .05, ht: .05, hb: .05 }, { z: -4.4, x: 1.35, y: .08, w: .42, ht: .26, hb: .32, n: 3 }, { z: -5.7, x: 1.28, y: .03, w: .5, ht: .27, hb: .3, n: 3 },
      { z: -6.5, x: 1.3, y: .02, w: .34, ht: .14, hb: .14, n: 3 }, { z: -6.95, x: 1.32, y: .02, w: .12, ht: .05, hb: .05 }] }],
    wing: { y: .2, ...pan(1.6, 5.37, .37, 34, 1.6, -14) },
    lerx: null,
    hstab: { y: .28, anh: 0, ...pan(1.3, 3.66, -4.5, 38, .9, -12) },
    tails: [fin(1.2, .4, -26 * D, 2.15, -4.38, 36, 1.3, 18), fin(-1.2, .4, 26 * D, 2.15, -4.38, 36, 1.3, 18)],
    ventral: false,
    pylonsAt: [[1.0, -.95, -.5, 'bay'], [.45, -.98, -1.3, 'bay'], [1.5, -.75, -2.4, 'bay']],
    bayAt: [[.62, null, -.7, 'main'], [.22, null, -1.2, 'main'], [.42, null, -1.6, 'main']], // all stores in the two main bays
    spine: null,
    gunX: 1.0, gunY: .58, gunZ: .5, cftX: 1.15, cft: [.62, .5, -4.0], tank: { y: -1.55, z: -.8 }, pod: [1.3, -1.0, 0], irst: [0, -.5, 5.4],
  },
  // J-35A: L ~17.3, span ~11.5 (published estimates). Next to the F-35 it is longer and
  // flatter: long pointed chined nose, frameless bubble canopy, DSI intakes under the canopy
  // rear, sharper LE sweep with a straight trailing edge, big canted fins on tail booms, stabs
  // overhanging a pair of close-set round serrated nozzles with a short stinger between them.
  j35: {
    length: 17.3, fusR: 40,
    fus: [
      { z: 8.65, w: .03, ht: .03, hb: .03, y: .02 }, ch({ z: 7.6, w: .42, ht: .26, hb: .36, y: .07, nx: 2, ny: 1.0, nyb: 1.05 }), ch({ z: 6.4, w: .77, ht: .47, hb: .6, y: .15, nx: 2.1, ny: 1.0, nyb: 1.15 }),
      { z: 5.2, w: .93, ht: .76, hb: .64, cy: .1, pts: [[0, .76], [.51, .72], [.84, .39], [.93, .17], [.71, -.28], [.34, -.6], [0, -.64]] },
      { z: 4.0, w: 1.15, ht: .83, hb: .7, cy: .1, pts: [[0, .83], [.58, .77], [.99, .43], [1.15, .19], [1.08, -.1], [.77, -.5], [.35, -.68], [0, -.7]] },
      { z: 3.0, w: 1.93, ht: .91, hb: .74, cy: .1, pts: [[0, .91], [.49, .86], [1.16, .53], [1.77, .4], [1.93, .17], [1.71, -.32], [1.4, -.62], [.61, -.68], [0, -.74]] },
      { z: 1.0, w: 2.1, ht: .8, hb: .76, cy: .1, pts: [[0, .8], [.43, .77], [1.34, .43], [1.89, .37], [2.1, .17], [1.83, -.42], [1.46, -.7], [.49, -.72], [0, -.76]] },
      { z: -1.8, w: 2.5, ht: .74, hb: .74, cy: .1, pts: [[0, .74], [.47, .7], [1.18, .44], [2.12, .27], [2.48, .18], [2.5, .08], [2.3, -.04], [1.83, -.4], [1.42, -.7], [.59, -.72], [0, -.74]] },
      { z: -4.2, w: 2.35, ht: .64, hb: .6, cy: .1, pts: [[0, .64], [.57, .64], [1.27, .44], [2.16, .25], [2.35, .1], [2.03, -.15], [1.59, -.55], [.95, -.62], [.38, -.52], [0, -.5]] },
      { z: -5.6, w: 2.15, ht: .59, hb: .55, cy: .1, pts: [[0, .57], [.65, .59], [1.37, .47], [2.02, .27], [2.15, .1], [1.89, -.15], [1.49, -.5], [.85, -.55], [.33, -.45], [0, -.42]] },
      { z: -6.2, w: 1.84, ht: .55, hb: .5, cy: .1, pts: [[0, .43], [.75, .55], [1.43, .47], [1.77, .24], [1.84, .05], [1.56, -.35], [.82, -.5], [.27, -.35], [0, -.3]] },
      { z: -6.3, w: 1.43, ht: .35, hb: .35, y: .06, n: 3 },
    ],
    canopy: { z0: 6.0, z1: 2.5, y: .66, w: .44, h: .6, p: .75, q: .8, frames: [], gold: true },
    engines: [{ x: .74, y: .05, z: -6.0, r: .47 }, { x: -.74, y: .05, z: -6.0, r: .47 }],
    inlets: [{ rake: [-.8, .3], face: .9, st: [
      { z: 3.5, x: 1.47, y: .06, w: .43, ht: .42, hb: .5, cy: 0, full: true, pts: [[.43, .1], [.28, .4], [-.34, .42], [-.34, -.5], [.22, -.47]] },
      { z: 2.9, x: 1.47, y: .06, w: .43, ht: .42, hb: .5, cy: 0, full: true, pts: [[.43, .1], [.28, .4], [-.34, .42], [-.34, -.5], [.22, -.47]] }, { z: 1.8, x: 1.4, y: .03, w: .34, ht: .36, hb: .4, n: 3 },
      { z: 0, x: .9, y: 0, w: .2, ht: .18, hb: .18 }] }],
    extra: [{ mirror: true, st: [{ z: -4.6, x: 1.85, y: .1, w: .05, ht: .05, hb: .05 }, { z: -5.6, x: 1.8, y: .1, w: .42, ht: .2, hb: .26, n: 3 }, { z: -7.4, x: 1.8, y: .12, w: .38, ht: .14, hb: .18, n: 3 },
      { z: -8.1, x: 1.8, y: .15, w: .18, ht: .06, hb: .08 }, { z: -8.3, x: 1.8, y: .16, w: .04, ht: .03, hb: .03 }] },
    { st: [{ z: -6.1, w: .26, ht: .16, hb: .16, y: .08 }, { z: -7.2, w: .12, ht: .1, hb: .1, y: .1 }, { z: -7.5, w: .03, ht: .03, hb: .03, y: .1 }] }],
    wing: { y: .12, ...pan(2.15, 5.75, .46, 40, 1.35, -5) },
    lerx: null,
    hstab: { y: .22, anh: 0, ...pan(1.75, 4.15, -5.25, 45, 1.0, 0) },
    tails: [fin(1.82, .6, -26 * D, 2.6, -4.6, 44, 1.1, 12), fin(-1.82, .6, 26 * D, 2.6, -4.6, 44, 1.1, 12)],
    ventral: false,
    pylonsAt: [[1.15, -.85, -.5, 'bay'], [.5, -.85, -1.3, 'bay'], [1.75, -.75, -2.6, 'bay']],
    bayAt: [[.66, null, -.7, 'main'], [.24, null, -1.2, 'main'], [.45, null, -1.6, 'main']], // all stores in the main bays
    spine: null,
    gunX: 1.05, gunY: .58, gunZ: 1.6, cftX: 1.45, cft: [.56, .5, -4.5], tank: { y: -1.45, z: -1 }, pod: [1.5, -.95, 0], irst: [0, -.56, 5.6],
  },
  // MiG-29: L 17.32, span 11.36, LE 42. Sections measured off a reference model (FlightGear MiG-29) and
  // photos: long pitot on a drooped radome, bubble canopy on a humped spine, ogival LERX, wedge intakes
  // under the LERX, nacelles apart under a flat lifting body, fins on booms beside the engines.
  mig29: {
    length: 17.3, fusR: 36,
    fus: [
      { z: 8.6, w: .02, ht: .02, hb: .02, y: .02 }, { z: 7.4, w: .04, ht: .04, hb: .04, y: .14 }, { z: 7.3, w: .12, ht: .12, hb: .12, y: .16 },
      { z: 7.0, w: 0.21, ht: 0.21, hb: 0.21, cy: 0.19, pts: [[.0, .21], [.06, .21], [.08, .2], [.11, .18], [.15, .15], [.19, .1], [.21, .05], [.21, .02], [.21, -.01], [.2, -.06], [.18, -.11], [.15, -.15], [.12, -.17], [.1, -.19], [.05, -.21], [.0, -.21]] },
      { z: 6.5, w: 0.34, ht: 0.34, hb: 0.34, cy: 0.24, pts: [[.0, .34], [.09, .33], [.11, .32], [.17, .29], [.24, .24], [.3, .16], [.33, .08], [.33, .06], [.34, -.01], [.32, -.1], [.29, -.18], [.23, -.25], [.19, -.28], [.16, -.3], [.09, -.33], [.0, -.34]] },
      { z: 5.5, w: 0.46, ht: 0.47, hb: 0.47, cy: 0.36, pts: [[.0, .47], [.12, .46], [.23, .41], [.29, .36], [.33, .33], [.4, .23], [.45, .12], [.46, .03], [.46, .0], [.44, -.13], [.4, -.24], [.32, -.34], [.25, -.39], [.23, -.41], [.12, -.46], [.0, -.47]] },
      { z: 4.5, w: 0.50, ht: 0.56, hb: 0.56, cy: 0.48, pts: [[0, .56], [.22, .56], [.38, .41], [.42, .3], [.46, .16], [.48, .0], [.48, .0], [.48, -.16], [.5, -.29], [.35, -.39], [.33, -.41], [.24, -.49], [.12, -.54], [.0, -.56]] },
      { z: 3.5, w: 0.59, ht: 0.58, hb: 0.58, cy: 0.53, pts: [[0, .58], [.42, .58], [.48, .48], [.49, .33], [.52, .22], [.51, .02], [.59, -.11], [.53, -.39], [.31, -.49], [.28, -.5], [.13, -.56], [.0, -.58]] },
      { z: 2.5, w: 0.55, ht: 0.61, hb: 0.61, cy: 0.56, pts: [[0, .61], [.44, .61], [.46, .5], [.49, .33], [.54, .13], [.54, .09], [.55, -.45], [.43, -.48], [.23, -.54], [.07, -.59], [.0, -.61]] },
      { z: 1.5, w: 0.58, ht: 0.80, hb: 0.80, cy: 0.62, pts: [[.0, .8], [.13, .75], [.23, .68], [.33, .57], [.42, .4], [.47, .27], [.56, .14], [.58, .11], [.52, -.58], [.49, -.59], [.39, -.8], [0, -.8]] },
      { z: 0.5, w: 1.08, ht: 0.98, hb: 0.98, cy: 0.28, pts: [[.0, .98], [.15, .89], [.27, .76], [.38, .64], [.57, .52], [1.03, .24], [1.02, -.18], [1.04, -.43], [1.02, -.74], [1.08, -.88], [.65, -.97], [.52, -.98], [0, -.98]] },
      { z: -1.0, w: 1.25, ht: 0.89, hb: 0.88, cy: 0.15, pts: [[.0, .89], [.1, .86], [.4, .74], [.59, .68], [.79, .61], [1.09, .55], [1.23, .38], [.94, -.17], [1.25, -.49], [1.17, -.72], [1.03, -.82], [.72, -.88], [.48, -.86], [.0, -.18]] },
      { z: -2.5, w: 1.33, ht: 0.77, hb: 0.77, cy: 0.07, pts: [[.0, .77], [.08, .74], [.34, .65], [.5, .62], [.77, .59], [1.01, .56], [1.33, .52], [1.28, .01], [1.3, -.15], [1.3, -.34], [1.19, -.57], [.92, -.74], [.68, -.77], [.09, -.19], [.0, -.19]] },
      { z: -4.0, w: 1.45, ht: 0.64, hb: 0.62, cy: -0.01, pts: [[.0, .64], [.1, .61], [.22, .56], [.78, .61], [1.13, .54], [1.21, .49], [1.45, .08], [1.38, -.18], [1.33, -.35], [1.08, -.6], [.84, -.62], [.0, -.09]] },
      { z: -5.0, w: 1.44, ht: 0.58, hb: 0.55, cy: -0.02, pts: [[.0, .46], [.07, .43], [.3, .43], [.77, .58], [1.11, .55], [1.3, .44], [1.44, .08], [1.44, -.12], [1.38, -.3], [1.11, -.55], [.62, -.45], [.0, -.02]] },
      { z: -5.55, w: .42, ht: .26, hb: .22, y: .02, n: 2.4 }, { z: -6.5, w: .2, ht: .15, hb: .15, y: 0, n: 2 }, // centre beam
      { z: -7.0, w: .15, ht: .13, hb: .13, y: 0 }, { z: -7.25, w: .04, ht: .04, hb: .04, y: 0 },                           // brake-chute can
    ],
    canopy: { z0: 4.4, z1: 1.75, y: 1.02, w: .45, h: .52, hb: .1, p: .6, q: .6, frames: [.3] },
    engines: [{ x: .98, y: -.27, z: -5.85, r: .5 }, { x: -.98, y: -.27, z: -5.85, r: .5 }],
    inlets: [{ rake: [-.7, 0], face: .84, st: [
      { z: 1.9, x: .98, y: -.25, w: .36, ht: .33, hb: .33, n: 4.5 }, { z: 1.3, x: .98, y: -.25, w: .37, ht: .34, hb: .34, n: 4.5 }, { z: -.5, x: .98, y: -.28, w: .38, ht: .36, hb: .36, n: 3.5 },
      { z: -2.5, x: .96, y: -.26, w: .36, ht: .36, hb: .36, n: 3 }, { z: -4.0, x: .9, y: -.2, w: .2, ht: .2, hb: .2 }] }],
    extra: [{ mirror: true, st: [{ z: -3.4, x: .98, y: -.33, w: .58, ht: .44, hb: .48, n: 2.2 }, { z: -4.8, x: .98, y: -.32, w: .58, ht: .46, hb: .46, n: 2.2 },
      { z: -5.45, x: .98, y: -.28, w: .53, ht: .5, hb: .5, n: 2 }, { z: -5.72, x: .98, y: -.27, w: .505, ht: .505, hb: .505, n: 2 }, { z: -5.74, x: .98, y: -.27, w: .3, ht: .3, hb: .3, n: 2 }] },
    { mirror: true, st: [{ z: -3.6, x: 1.82, y: .25, w: .05, ht: .05, hb: .05 }, { z: -4.6, x: 1.82, y: .25, w: .18, ht: .14, hb: .16, n: 3 }, { z: -7.6, x: 1.83, y: .24, w: .16, ht: .12, hb: .14, n: 3 },
      { z: -8.4, x: 1.84, y: .22, w: .08, ht: .06, hb: .06 }, { z: -8.65, x: 1.84, y: .22, w: .03, ht: .03, hb: .03 }] }],
    wing: { y: .38, ...pan(1.8, 5.8, -.55, 39, 1.1, 18) },
    lerx: { s0: .5, s1: 1.75, le0: 4.1, le1: -.45, c0: 4.6, c1: 1.6 },
    hstab: { y: .23, anh: 0, ...pan(1.8, 3.95, -5.25, 50, .5, 16) },
    tails: [fin(1.8, .45, -5 * D, 2.65, -3.6, 50, .45, 13), fin(-1.8, .45, 5 * D, 2.65, -3.6, 50, .45, 13)],
    ventral: false,
    pylonsAt: [[4.6, .15, -2.9], [3.3, .15, -2.1], [2.5, .12, -1.6]],
    spine: null,
    gunX: .9, gunY: .55, gunZ: 1.4, cftX: 1.3, cft: [.45, .3, -2.5], tank: { y: -1.35, z: -1.2 }, pod: [1.2, -1.2, -.5], irst: [.25, 1.08, 4.7],
  },
  // Eurofighter Typhoon: L 15.96, span 10.95, LE 53. Sections measured off a reference model (FlightGear
  // Eurofighter) and photos: slim nose on a pitot, canards just behind the radome, wide chin intake with a
  // drooping lip, low cropped-delta wing, single big fin, two close-set nozzles under a short tail cone.
  typhoon: {
    length: 16.0, fusR: 36,
    fus: [
      { z: 8.0, w: .02, ht: .02, hb: .02, y: .02 }, { z: 7.7, w: .05, ht: .05, hb: .05, y: .05 },
      { z: 7.5, w: 0.18, ht: 0.18, hb: 0.18, cy: 0.05, pts: [[.0, .18], [.03, .18], [.07, .16], [.11, .14], [.14, .11], [.15, .1], [.17, .06], [.18, -.03], [.16, -.07], [.16, -.08], [.12, -.13], [.11, -.13], [.07, -.16], [.02, -.17], [.0, -.18]] },
      { z: 7.0, w: 0.31, ht: 0.30, hb: 0.31, cy: 0.10, pts: [[.03, .3], [.05, .3], [.13, .28], [.19, .25], [.22, .21], [.26, .18], [.29, .1], [.3, .02], [.31, -.04], [.3, -.08], [.25, -.16], [.21, -.22], [.17, -.25], [.11, -.28], [.04, -.3], [.0, -.31]] },
      { z: 6.2, w: 0.47, ht: 0.46, hb: 0.46, cy: 0.19, pts: [[.0, .46], [.08, .45], [.19, .42], [.29, .37], [.37, .28], [.39, .26], [.44, .15], [.47, -.07], [.43, -.17], [.41, -.2], [.32, -.33], [.29, -.35], [.17, -.42], [.06, -.45], [.0, -.46]] },
      { z: 5.2, w: 0.55, ht: 0.51, hb: 0.51, cy: 0.28, pts: [[0, .51], [.29, .51], [.4, .42], [.46, .33], [.52, .22], [.55, -.16], [.52, -.27], [.42, -.41], [.27, -.48], [.15, -.51], [.0, -.51]] },
      { z: 4.2, w: 0.65, ht: 0.54, hb: 0.55, cy: 0.29, pts: [[0, .54], [.41, .54], [.48, .48], [.6, .3], [.62, .27], [.65, -.18], [.62, -.31], [.53, -.45], [.39, -.51], [.22, -.54], [.01, -.55]] },
      { z: 3.2, w: 0.79, ht: 0.56, hb: 0.58, cy: 0.28, pts: [[0, .56], [.42, .56], [.52, .49], [.59, .39], [.68, .26], [.72, -.21], [.79, -.52], [.64, -.53], [.4, -.56], [.27, -.55], [.17, -.55], [.01, -.58]] },
      { z: 2.2, w: 0.92, ht: 0.88, hb: 0.88, cy: 0.02, pts: [[.0, .88], [.18, .87], [.38, .85], [.47, .79], [.71, .5], [.78, .07], [.84, -.16], [.92, -.38], [.92, -.81], [.67, -.84], [.47, -.86], [.18, -.88], [0, -.88]] },
      { z: 1.0, w: 1.03, ht: 0.92, hb: 0.92, cy: 0.09, pts: [[.01, .92], [.12, .89], [.25, .73], [.52, .68], [.62, .62], [.78, .41], [.81, .3], [.87, -.16], [1.03, -.43], [1.02, -.86], [.76, -.88], [.37, -.91], [.2, -.92], [0, -.92]] },
      { z: 0.0, w: 1.12, ht: 0.88, hb: 0.88, cy: 0.07, pts: [[.0, .88], [.17, .83], [.25, .72], [.48, .7], [.64, .62], [.81, .41], [.92, .03], [.93, -.09], [1.11, -.49], [1.12, -.75], [1.11, -.84], [.69, -.87], [.46, -.88], [.21, -.88], [.06, -.88], [0, -.88]] },
      { z: -1.5, w: 1.02, ht: 0.90, hb: 0.90, cy: 0.06, pts: [[.0, .9], [.18, .84], [.24, .73], [.55, .69], [.73, .61], [.9, .39], [1.02, -.09], [.46, -.9], [.25, -.89], [.07, -.88], [0, -.88]] },
      { z: -3.0, w: 1.13, ht: 0.83, hb: 0.82, cy: 0.06, pts: [[.01, .83], [.12, .81], [.32, .66], [.75, .58], [.8, .56], [.97, .36], [1.04, .04], [1.07, -.16], [1.13, -.66], [.97, -.77], [.55, -.82], [.26, -.8], [.19, -.8], [.07, -.78], [0, -.78]] },
      { z: -4.5, w: 1.27, ht: 0.78, hb: 0.77, cy: 0.13, pts: [[.01, .78], [.12, .77], [.39, .53], [.59, .51], [.82, .41], [.92, .31], [1.04, .03], [1.09, -.18], [1.27, -.56], [1.27, -.64], [.93, -.67], [.62, -.77], [.35, -.74], [.19, -.72], [.04, -.66]] },
      { z: -5.5, w: 1.24, ht: 0.75, hb: 0.74, cy: 0.15, pts: [[.01, .75], [.12, .74], [.16, .46], [.3, .44], [.74, .33], [.83, .3], [1.01, .09], [1.09, -.22], [1.24, -.52], [1.24, -.58], [.8, -.7], [.57, -.74], [.29, -.68], [.19, -.66], [.04, -.57]] },
      { z: -6.1, w: 1.08, ht: 0.70, hb: 0.70, cy: 0.15, pts: [[.0, .7], [.12, .7], [.15, .37], [.6, .3], [.84, .2], [.98, .02], [1.08, -.23], [1.05, -.44], [1.02, -.47], [.72, -.69], [.5, -.7], [.19, -.61], [.05, -.53]] },
      { z: -6.35, w: 1.05, ht: .5, hb: .5, y: -.03, n: 3 },
    ],
    canopy: { z0: 5.25, z1: 2.1, y: .78, w: .42, h: .52, hb: .1, p: .65, q: .6, frames: [.28] },
    engines: [{ x: .53, y: -.03, z: -6.55, r: .47 }, { x: -.53, y: -.03, z: -6.55, r: .47 }],
    inlets: [{ center: true, rake: [-.35, 0], chev: .9, st: [
      { z: 3.05, w: .8, ht: .27, hb: .3, y: -.56, n: 2.8 }, { z: 2.5, w: .8, ht: .28, hb: .3, y: -.56, n: 2.8 }, { z: .8, w: .74, ht: .3, hb: .28, y: -.5, n: 3 },
      { z: -.8, w: .66, ht: .3, hb: .26, y: -.45, n: 3 }, { z: -2.2, w: .5, ht: .25, hb: .18, y: -.4 }, { z: -3.0, w: .2, ht: .1, hb: .05, y: -.32 }] }],
    extra: [{ st: [{ z: -5.6, y: .62, w: .03, ht: .03, hb: .03 }, { z: -5.9, y: .62, w: .15, ht: .2, hb: .2 }, { z: -7.0, y: .6, w: .13, ht: .16, hb: .12 }, { z: -7.3, y: .58, w: .04, ht: .04, hb: .04 }] }],
    wing: { y: -.33, ...pan(1.1, 5.4, 1.87, 51, 1.3, -5) },
    lerx: null,
    canard: { y: .12, dih: -12 * D, s0: .55, s1: 1.95, le0: 5.72, le1: 4.38, c0: 1.3, c1: .55 },
    hstab: null,
    tails: [fin(0, .82, 0, 2.62, -3.15, 56, 1.05, 26)],
    ventral: false,
    pylonsAt: [[4.4, -.48, -3.0], [.55, -.9, .6], [.55, -.88, -2.6], [3.1, -.44, -2.4]],
    spine: null,
    gunX: -.95, gunY: -.2, gunZ: 2.0, cftX: .9, cft: [.45, .2, -3.0], tank: { y: -1.4, z: -1 }, pod: [.6, -1.2, -1.2], irst: [.35, .62, 5.6],
  },
  // F-14B Tomcat: L 19.1, span 19.54 spread / 11.65 swept, LE 20-68. Sections measured off a reference model
  // (FlightGear F-14B) and photos: long radome, two-seat canopy, big box intakes set apart from the slim
  // forebody, 68-degree fixed glove, wide-set engines with the flat "pancake" tunnel between them, twin
  // fins, stabs on the nacelles, beaver tail. The outer wing panels swing about pivots in the glove.
  f14: {
    length: 19.1, fusR: 36,
    fus: [
      { z: 9.5, w: .03, ht: .03, hb: .03, y: .03 },
      { z: 9.0, w: 0.14, ht: 0.14, hb: 0.14, cy: 0.03, pts: [[.0, .14], [.03, .14], [.06, .13], [.08, .12], [.1, .1], [.12, .08], [.13, .05], [.14, .03], [.14, .0], [.14, -.03], [.12, -.08], [.1, -.1], [.08, -.12], [.05, -.13], [.03, -.14], [.0, -.14]] },
      { z: 8.4, w: 0.34, ht: 0.35, hb: 0.35, cy: 0.07, pts: [[.0, .35], [.07, .35], [.14, .33], [.2, .29], [.25, .25], [.29, .19], [.32, .13], [.34, .06], [.34, -.01], [.32, -.14], [.29, -.2], [.25, -.26], [.19, -.3], [.13, -.33], [.07, -.35], [.0, -.35]] },
      { z: 7.5, w: 0.53, ht: 0.56, hb: 0.56, cy: 0.15, pts: [[.0, .56], [.11, .55], [.22, .52], [.3, .46], [.38, .39], [.44, .3], [.49, .2], [.52, .09], [.53, -.04], [.53, -.16], [.48, -.34], [.41, -.43], [.32, -.5], [.24, -.53], [.14, -.55], [.0, -.56]] },
      { z: 6.5, w: 0.66, ht: 0.69, hb: 0.69, cy: 0.24, pts: [[.0, .69], [.14, .68], [.28, .63], [.37, .57], [.46, .48], [.55, .37], [.61, .25], [.64, .11], [.66, -.03], [.66, -.18], [.6, -.43], [.52, -.53], [.4, -.62], [.28, -.67], [.14, -.68], [.0, -.69]] },
      { z: 5.5, w: 0.72, ht: 0.68, hb: 0.67, cy: 0.25, pts: [[0, .68], [.43, .68], [.52, .55], [.59, .43], [.66, .29], [.71, .0], [.72, -.15], [.69, -.31], [.65, -.42], [.58, -.54], [.46, -.63], [.34, -.67], [0, -.67]] },
      { z: 4.5, w: 0.75, ht: 0.66, hb: 0.66, cy: 0.22, pts: [[0, .66], [.54, .66], [.62, .55], [.69, .4], [.73, .26], [.75, .11], [.75, -.11], [.73, -.28], [.68, -.41], [.64, -.51], [.53, -.59], [.36, -.65], [.22, -.66], [0, -.66]] },
      { z: 3.5, w: 0.78, ht: 0.70, hb: 0.70, cy: 0.25, pts: [[0, .7], [.56, .7], [.59, .64], [.68, .48], [.74, .32], [.77, .16], [.78, -.12], [.76, -.3], [.73, -.44], [.68, -.56], [.46, -.66], [.37, -.68], [.19, -.7], [0, -.7]] },
      { z: 2.5, w: 0.80, ht: 0.72, hb: 0.72, cy: 0.28, pts: [[0, .72], [.57, .72], [.61, .65], [.7, .46], [.75, .3], [.8, .1], [.78, -.13], [.77, -.29], [.74, -.52], [.7, -.6], [.45, -.69], [.28, -.71], [.23, -.72], [.06, -.72], [0, -.72]] },
      { z: 1.5, w: 0.79, ht: 0.91, hb: 0.91, cy: 0.46, pts: [[.0, .91], [.1, .89], [.31, .75], [.4, .61], [.57, .47], [.64, .39], [.71, .24], [.75, .05], [.79, -.32], [.76, -.53], [.71, -.75], [.7, -.78], [.45, -.88], [.26, -.9], [.08, -.91], [0, -.91]] },
      { z: 0.5, w: 0.76, ht: 0.81, hb: 0.80, cy: 0.36, pts: [[.0, .81], [.11, .79], [.26, .72], [.49, .55], [.6, .46], [.65, .38], [.76, .21], [.7, -.68], [.63, -.73], [.45, -.78], [.23, -.8], [.08, -.74], [0, -.74]] },
      { z: -0.8, w: 0.73, ht: 0.67, hb: 0.67, cy: 0.23, pts: [[.0, .67], [.09, .66], [.3, .59], [.38, .57], [.54, .44], [.73, .37], [.68, -.58], [.47, -.64], [.25, -.66], [.22, -.67], [.03, -.59]] },
      { z: -2.2, w: 2.34, ht: 0.82, hb: 0.78, cy: -0.12, pts: [[.05, .78], [.24, .76], [.39, .7], [.42, .67], [1.07, .78], [1.55, .82], [2.34, .69], [2.32, .45], [1.95, -.4], [1.94, -.42], [1.68, -.78], [.38, -.32], [.23, -.32], [.17, -.32], [.09, -.27], [.02, -.25]] },
      // aft: the flat "pancake" between the nacelles and the shelves carrying the stabs (fitted to the
      // FlightGear F-14B); the nacelles themselves are separate round tubes (extra) so the gap under the
      // pancake stays open, then the beaver tail runs on past the nozzles
      { z: -3.5, w: 2.35, ht: .5, hb: .46, cy: 0, pts: [[0, .45], [.7, .45], [1.2, .5], [1.9, .47], [2.35, .4], [2.35, 0], [2.2, -.32], [.75, -.46], [0, -.46]] },
      { z: -5.0, w: 2.35, ht: .4, hb: .45, cy: 0, pts: [[0, .26], [.8, .27], [1.4, .4], [2.0, .38], [2.35, .2], [2.35, -.1], [2.2, -.38], [.75, -.45], [0, -.44]] },
      { z: -6.0, w: 2.35, ht: .37, hb: .41, cy: 0, pts: [[0, .17], [.8, .17], [1.2, .37], [1.9, .36], [2.35, .28], [2.35, -.15], [2.2, -.41], [.75, -.39], [0, -.39]] },
      { z: -7.0, w: 2.3, ht: .34, hb: .5, cy: 0, pts: [[0, .08], [.8, .08], [1.2, .34], [1.9, .33], [2.3, .24], [2.3, -.15], [2.2, -.5], [.75, -.31], [0, -.31]] },
      { z: -7.6, w: 2.2, ht: .3, hb: .45, cy: 0, pts: [[0, .03], [.8, .03], [1.2, .3], [1.9, .3], [2.2, .19], [2.2, -.13], [2.1, -.45], [.75, -.27], [0, -.27]] },
      { z: -7.95, w: .75, ht: .13, hb: .13, y: -.12, n: 4 }, { z: -8.7, w: .65, ht: .1, hb: .1, y: -.08, n: 4 }, { z: -9.2, w: .45, ht: .08, hb: .08, y: -.06, n: 3 },
      { z: -9.5, w: .15, ht: .05, hb: .05, y: -.04 }, { z: -9.55, w: .02, ht: .02, hb: .02, y: -.04 },
    ],
    canopy: { z0: 6.3, z1: 1.6, y: .88, w: .47, h: .78, hb: .1, p: .6, q: .55, frames: [.22, .56] },
    engines: [{ x: 1.47, y: -.3, z: -7.7, r: .6 }, { x: -1.47, y: -.3, z: -7.7, r: .6 }],
    inlets: [{ rake: [.5, 0], face: .84, st: [
      { z: 2.65, x: 1.36, y: -.08, w: .44, ht: .6, hb: .6, n: 5 }, { z: 2.0, x: 1.36, y: -.08, w: .44, ht: .6, hb: .6, n: 5 }, { z: 0, x: 1.38, y: -.12, w: .45, ht: .58, hb: .58, n: 4.5 },
      { z: -2.0, x: 1.45, y: -.2, w: .45, ht: .55, hb: .55, n: 4 }, { z: -3.5, x: 1.48, y: -.27, w: .4, ht: .45, hb: .45, n: 3 }] }],
    extra: [{ mirror: true, st: [{ z: -2.0, x: 1.45, y: -.3, w: .68, ht: .6, hb: .66, n: 2.2 }, { z: -3.5, x: 1.46, y: -.33, w: .72, ht: .68, hb: .71, n: 2.2 },
      { z: -5.0, x: 1.47, y: -.33, w: .72, ht: .7, hb: .72, n: 2.2 }, { z: -6.0, x: 1.47, y: -.32, w: .7, ht: .68, hb: .7, n: 2.2 }, { z: -7.0, x: 1.47, y: -.3, w: .66, ht: .64, hb: .65, n: 2.1 },
      { z: -7.53, x: 1.47, y: -.3, w: .61, ht: .61, hb: .61, n: 2 }, { z: -7.56, x: 1.47, y: -.3, w: .35, ht: .35, hb: .35, n: 2 }] }, // engine nacelles
    { mirror: true, st: [{ z: -7.3, x: 2.12, y: 0, w: .22, ht: .17, hb: .3 }, { z: -8.7, x: 2.12, y: -.06, w: .16, ht: .1, hb: .12 }, { z: -9.0, x: 2.12, y: -.06, w: .03, ht: .03, hb: .03 }] }], // stab shelves
    wing: { y: .42, ...pan(2.7, 9.55, -.99, 23, .9, 12.7) },
    sweep: { pivot: [2.7, -1.9], max: 46 },
    lerx: { s0: .78, s1: 3.1, le0: 4.4, le1: -.85, c0: 7.3, c1: 1.5 },
    hstab: { y: -.25, anh: 0, ...pan(2.1, 4.97, -5.1, 51, .5, 12) },
    tails: [fin(1.62, .5, -4 * D, 2.45, -5.97, 45, 1.0, 32), fin(-1.62, .5, 4 * D, 2.45, -5.97, 45, 1.0, 32)],
    ventral: { x: 1.43, y: -.95, s1: .5, le0: -4.3, le1: -5.2, c0: 2.8, c1: 1.6, splay: .2 },
    pylonsAt: [[2.55, .12, .2], [.48, -.58, -1.2], [.48, -.58, -4.6], [1.35, -.62, -2.9]],
    spine: null,
    gunX: .62, gunY: -.2, gunZ: 6.0, cftX: 1.6, cft: [.5, .3, -2.5], tank: { y: -1.25, z: -2.0 }, pod: [1.45, -.95, 0], irst: [0, -.7, 7.25],
  },
  // J-20: L 20.4, span 12.9, LE ~48. No reference model: built from published dimensions and photos. Long
  // chined nose, big gold canopy set well forward, side DSI intakes with canards on top of them, LERX into a
  // cropped delta wing, all-moving fins canted outward on short booms, canted ventral fins, close-set engines.
  j20: {
    length: 20.4, fusR: 40,
    fus: [
      { z: 10.21, w: .03, ht: .03, hb: .03, y: .02 }, ch({ z: 9.75, w: .16, ht: .11, hb: .14, y: .03, nx: 2, ny: 1.1, nyb: 1.1 }), ch({ z: 8.9, w: .31, ht: .2, hb: .27, y: .05, nx: 2, ny: 1.0, nyb: 1.05 }),
      ch({ z: 7.6, w: .5, ht: .32, hb: .4, y: .08, nx: 2, ny: 1.0, nyb: 1.05 }), ch({ z: 6.4, w: .77, ht: .47, hb: .6, y: .15, nx: 2.1, ny: 1.0, nyb: 1.15 }),
      { z: 6.14, w: .93, ht: .76, hb: .64, cy: .1, pts: [[0, .76], [.51, .72], [.84, .39], [.93, .17], [.71, -.28], [.34, -.6], [0, -.64]] },
      { z: 4.72, w: 1.15, ht: .83, hb: .7, cy: .1, pts: [[0, .83], [.58, .77], [.99, .43], [1.15, .19], [1.08, -.1], [.77, -.5], [.35, -.68], [0, -.7]] },
      { z: 3.54, w: 1.70, ht: .91, hb: .74, cy: .1, pts: [[0.00, .91], [0.43, .86], [1.02, .53], [1.56, .4], [1.70, .17], [1.50, -.32], [1.23, -.62], [0.54, -.68], [0.00, -.74]] },
      { z: 1.18, w: 1.85, ht: .8, hb: .76, cy: .1, pts: [[0.00, .8], [0.38, .77], [1.18, .43], [1.66, .37], [1.85, .17], [1.61, -.42], [1.28, -.7], [0.43, -.72], [0.00, -.76]] },
      { z: -2.48, w: 2.20, ht: .74, hb: .74, cy: .1, pts: [[0.00, .74], [0.41, .7], [1.04, .44], [1.87, .27], [2.18, .18], [2.20, .08], [2.02, -.04], [1.61, -.4], [1.25, -.7], [0.52, -.72], [0.00, -.74]] },
      { z: -5.8, w: 2.07, ht: .64, hb: .6, cy: .1, pts: [[0.00, .64], [0.50, .64], [1.12, .44], [1.90, .25], [2.07, .1], [1.79, -.15], [1.40, -.55], [0.84, -.62], [0.33, -.52], [0.00, -.5]] },
      { z: -7.73, w: 1.89, ht: .59, hb: .55, cy: .1, pts: [[0.00, .57], [0.57, .59], [1.21, .47], [1.78, .27], [1.89, .1], [1.66, -.15], [1.31, -.5], [0.75, -.55], [0.29, -.45], [0.00, -.42]] },
      { z: -8.56, w: 1.62, ht: .55, hb: .5, cy: .1, pts: [[0.00, .43], [0.66, .55], [1.26, .47], [1.56, .24], [1.62, .05], [1.37, -.35], [0.72, -.5], [0.24, -.35], [0.00, -.3]] },
      { z: -8.69, w: 1.26, ht: .35, hb: .35, y: .06, n: 3 },
    ],
    canopy: { z0: 5.9, z1: 1.9, y: .7, w: .5, h: .74, p: .72, q: .8, frames: [], gold: true },
    engines: [{ x: .66, y: .05, z: -8.7, r: .5 }, { x: -.66, y: .05, z: -8.7, r: .5 }],
    inlets: [{ rake: [-.8, .3], face: .9, st: [
      { z: 3.4, x: 1.3, y: .06, w: .42, ht: .42, hb: .5, cy: 0, full: true, pts: [[.42, .1], [.27, .4], [-.33, .42], [-.33, -.5], [.21, -.47]] },
      { z: 2.8, x: 1.3, y: .06, w: .42, ht: .42, hb: .5, cy: 0, full: true, pts: [[.42, .1], [.27, .4], [-.33, .42], [-.33, -.5], [.21, -.47]] }, { z: 1.4, x: 1.22, y: .03, w: .34, ht: .36, hb: .4, n: 3 },
      { z: -.6, x: .8, y: 0, w: .2, ht: .18, hb: .18 }] }],
    extra: [{ mirror: true, st: [{ z: -5.0, x: 1.55, y: .1, w: .05, ht: .05, hb: .05 }, { z: -6.2, x: 1.52, y: .1, w: .36, ht: .2, hb: .26, n: 3 }, { z: -9.0, x: 1.52, y: .12, w: .32, ht: .14, hb: .18, n: 3 },
      { z: -9.7, x: 1.52, y: .15, w: .15, ht: .06, hb: .08 }, { z: -9.9, x: 1.52, y: .16, w: .04, ht: .03, hb: .03 }] },
    { st: [{ z: -8.6, w: .24, ht: .16, hb: .16, y: .1 }, { z: -9.9, w: .1, ht: .08, hb: .08, y: .1 }, { z: -10.15, w: .03, ht: .03, hb: .03, y: .1 }] }],
    wing: { y: .12, ...pan(2.0, 6.45, -.8, 48, 1.2, -10) },
    canard: { y: .32, dih: -4 * D, s0: 1.25, s1: 3.2, le0: 2.9, le1: 1.05, c0: 2.0, c1: .7 },
    lerx: { s0: 1.3, s1: 2.25, le0: 1.0, le1: -1.05, c0: 2.6, c1: 1.0 },
    hstab: null,
    tails: [fin(1.52, .5, -20 * D, 2.35, -5.8, 50, .9, 15), fin(-1.52, .5, 20 * D, 2.35, -5.8, 50, .9, 15)],
    ventral: { x: 1.3, y: -.45, s1: .75, le0: -6.2, le1: -6.8, c0: 1.7, c1: .9, splay: .55 },
    pylonsAt: [[1.0, -.75, -1.0, 'bay'], [.45, -.75, -2.0, 'bay'], [1.6, -.65, -3.2, 'bay']],
    bayAt: [[.6, null, -1.4, 'main'], [.22, null, -2.0, 'main'], [.42, null, -2.6, 'main']], // all stores in the main bays
    spine: null,
    gunX: 1.0, gunY: .55, gunZ: 2.0, cftX: 1.3, cft: [.5, .45, -5.0], tank: { y: -1.4, z: -1.5 }, pod: [1.4, -.9, -.5], irst: [0, -.55, 6.8],
  },
  // Mirage 2000-5: L 14.36, span 9.13, LE 58. Sections measured off a reference model (FlightGear Mirage
  // 2000-5) and photos: slim pointed radome on a refuelling probe, small canopy flowing into a long spine,
  // half-round side intakes with shock cones, big tailless delta wing, single tall fin, one engine.
  m2k: {
    length: 14.4, fusR: 32,
    fus: [
      { z: 7.1, w: .02, ht: .02, hb: .02, y: .02 },
      { z: 6.7, w: 0.06, ht: 0.07, hb: 0.07, cy: 0.02, pts: [[.0, .07], [.02, .06], [.04, .05], [.06, .03], [.06, .0], [.06, -.03], [.04, -.05], [.02, -.06], [.0, -.07]] },
      { z: 6.2, w: 0.19, ht: 0.19, hb: 0.19, cy: 0.06, pts: [[.0, .19], [.04, .19], [.07, .18], [.1, .16], [.13, .14], [.16, .11], [.17, .07], [.18, .04], [.19, .0], [.17, -.07], [.15, -.11], [.13, -.14], [.1, -.16], [.07, -.18], [.04, -.19], [.0, -.19]] },
      { z: 5.5, w: 0.32, ht: 0.34, hb: 0.34, cy: 0.11, pts: [[.0, .34], [.06, .33], [.12, .31], [.18, .28], [.22, .25], [.27, .19], [.3, .13], [.31, .06], [.32, .0], [.31, -.07], [.26, -.19], [.22, -.24], [.18, -.28], [.12, -.31], [.06, -.33], [.0, -.34]] },
      { z: 4.5, w: 0.41, ht: 0.48, hb: 0.48, cy: 0.21, pts: [[.0, .48], [.08, .46], [.15, .44], [.24, .39], [.33, .28], [.38, .2], [.4, .11], [.41, .02], [.41, -.08], [.39, -.17], [.35, -.25], [.3, -.33], [.23, -.4], [.16, -.44], [.08, -.47], [.0, -.48]] },
      { z: 3.5, w: 0.43, ht: 0.50, hb: 0.50, cy: 0.24, pts: [[0, .5], [.33, .5], [.39, .34], [.4, .29], [.42, .18], [.43, .06], [.42, -.05], [.4, -.16], [.36, -.26], [.32, -.31], [.24, -.41], [.17, -.46], [.08, -.49], [.0, -.5]] },
      { z: 2.5, w: 0.44, ht: 0.49, hb: 0.49, cy: 0.29, pts: [[0, .49], [.38, .49], [.4, .42], [.43, .26], [.44, .19], [.44, .05], [.43, -.01], [.41, -.14], [.37, -.26], [.33, -.32], [.26, -.42], [.19, -.49], [0, -.49]] },
      { z: 1.5, w: 0.93, ht: 0.76, hb: 0.76, cy: 0.50, pts: [[.0, .76], [.08, .74], [.23, .61], [.3, .51], [.43, .33], [.61, .3], [.75, .22], [.89, .04], [.93, -.16], [.92, -.23], [.83, -.41], [.71, -.51], [.47, -.6], [.35, -.62], [.13, -.71], [.0, -.76]] },
      { z: 0.5, w: 0.88, ht: 0.74, hb: 0.74, cy: 0.48, pts: [[.0, .74], [.14, .67], [.2, .59], [.39, .5], [.58, .44], [.71, .35], [.79, .25], [.87, .02], [.88, -.07], [.87, -.19], [.77, -.41], [.69, -.5], [.53, -.59], [.35, -.65], [.2, -.67], [.0, -.74]] },
      { z: -0.5, w: 0.80, ht: 0.72, hb: 0.72, cy: 0.47, pts: [[.0, .72], [.11, .66], [.27, .62], [.44, .57], [.58, .5], [.71, .35], [.78, .18], [.8, .11], [.8, -.16], [.77, -.28], [.72, -.4], [.64, -.5], [.5, -.6], [.28, -.66], [.18, -.69], [.0, -.72]] },
      { z: -1.5, w: 0.76, ht: 0.71, hb: 0.71, cy: 0.47, pts: [[.0, .71], [.17, .7], [.34, .66], [.5, .59], [.6, .5], [.67, .4], [.72, .27], [.75, .14], [.76, .0], [.71, -.23], [.6, -.45], [.39, -.64], [.21, -.69], [.0, -.71]] },
      { z: -2.5, w: 0.70, ht: 0.71, hb: 0.71, cy: 0.47, pts: [[.0, .71], [.22, .68], [.32, .65], [.47, .59], [.56, .5], [.62, .39], [.67, .27], [.7, .14], [.7, -.14], [.67, -.26], [.62, -.39], [.52, -.53], [.47, -.59], [.35, -.64], [.17, -.69], [.0, -.71]] },
      { z: -3.6, w: .67, ht: .68, hb: .64, y: .44 },
      { z: -5.0, w: .6, ht: .6, hb: .58, y: .43 },
      { z: -6.0, w: .55, ht: .54, hb: .54, y: .42 },
      { z: -6.15, w: .53, ht: .52, hb: .52, y: .42 },
    ],
    canopy: { z0: 3.55, z1: 1.1, y: .72, w: .42, h: .62, hb: .1, p: .55, q: .6, frames: [.3] },
    engines: [{ x: 0, y: .42, z: -6.15, r: .5 }],
    inlets: [{ rake: [.35, 0], face: .82, st: [
      { z: 1.95, x: .66, y: .22, w: .24, ht: .36, hb: .36, n: 2 }, { z: 1.4, x: .66, y: .22, w: .24, ht: .36, hb: .36, n: 2 }, { z: .2, x: .6, y: .25, w: .22, ht: .32, hb: .32, n: 2 },
      { z: -1.2, x: .45, y: .3, w: .15, ht: .2, hb: .2 }], bump: { x: .6, y: .22, z: 2.0, rx: .11, ry: .11, rz: .32 } }],
    extra: [],
    wing: { y: .05, ...pan(.85, 4.45, 1.31, 58, .55, 0) },
    lerx: null,
    hstab: null,
    tails: [fin(0, 1.05, 0, 2.55, -2.62, 53, .85, 25)],
    ventral: false,
    probe: [.3, .6, 5.7, 4.2],
    pylonsAt: [[3.0, -.2, -2.7], [.95, -.25, -1.6], [.5, -.4, .8]],
    spine: null,
    gunX: .45, gunY: -.1, gunZ: 1.2, cftX: .8, cft: [.4, .3, -2.0], tank: { y: -1.1, z: -1.0 }, pod: [1.6, -.7, -1.5], irst: [0, .62, 4.4],
  },
  // F/A-18C Hornet: L 17.07, span 11.43 (12.3 over the tip rails), LE ~22. Sections measured off a reference
  // model (FlightGear F/A-18, scaled to the real length) and photos: long LEX from the windscreen to the wing,
  // D-shaped intakes tucked under the LEX, shoulder wing with tip rails, twin fins canted outward ahead of
  // the stabs, two close-set engines.
  f18: {
    length: 17.1, fusR: 36,
    fus: [
      { z: 8.5, w: .03, ht: .03, hb: .03, y: .02 },
      { z: 7.7, w: 0.24, ht: 0.29, hb: 0.29, cy: 0.06, pts: [[0.00, 0.29], [0.07, 0.27], [0.09, 0.26], [0.16, 0.22], [0.18, 0.18], [0.21, 0.14], [0.22, 0.08], [0.24, 0.00], [0.23, -0.03], [0.23, -0.08], [0.22, -0.12], [0.19, -0.18], [0.17, -0.20], [0.09, -0.26], [0.06, -0.27], [0.00, -0.29]] },
      { z: 6.6, w: 0.41, ht: 0.47, hb: 0.47, cy: 0.19, pts: [[0.00, 0.47], [0.05, 0.46], [0.16, 0.44], [0.28, 0.34], [0.32, 0.28], [0.38, 0.18], [0.39, 0.13], [0.41, 0.00], [0.40, -0.05], [0.38, -0.13], [0.35, -0.23], [0.30, -0.28], [0.25, -0.37], [0.16, -0.44], [0.12, -0.45], [0.00, -0.47]] },
      { z: 5.5, w: 0.49, ht: 0.61, hb: 0.61, cy: 0.32, pts: [[0.00, 0.61], [0.18, 0.57], [0.19, 0.57], [0.35, 0.43], [0.45, 0.23], [0.49, 0.00], [0.48, -0.02], [0.44, -0.25], [0.33, -0.44], [0.19, -0.57], [0.17, -0.57], [0.00, -0.61]] },
      { z: 4.4, w: 0.55, ht: 0.63, hb: 0.64, cy: 0.35, pts: [[0.00, 0.63], [0.37, 0.63], [0.39, 0.57], [0.47, 0.35], [0.47, 0.32], [0.51, 0.22], [0.55, 0.01], [0.54, -0.03], [0.50, -0.20], [0.50, -0.24], [0.40, -0.42], [0.39, -0.45], [0.21, -0.59], [0.18, -0.60], [0.00, -0.64]] },
      { z: 3.3, w: 0.57, ht: 0.68, hb: 0.68, cy: 0.38, pts: [[0.00, 0.68], [0.39, 0.68], [0.40, 0.67], [0.45, 0.47], [0.56, 0.37], [0.55, 0.14], [0.57, 0.00], [0.55, -0.13], [0.53, -0.26], [0.47, -0.37], [0.33, -0.55], [0.22, -0.63], [0.13, -0.65], [0.00, -0.68]] },
      { z: 2.2, w: 0.58, ht: 0.76, hb: 0.76, cy: 0.45, pts: [[0.00, 0.76], [0.38, 0.76], [0.41, 0.70], [0.48, 0.39], [0.53, 0.30], [0.55, 0.20], [0.58, 0.01], [0.56, -0.09], [0.54, -0.19], [0.53, -0.28], [0.44, -0.45], [0.35, -0.59], [0.27, -0.65], [0.16, -0.72], [0.00, -0.76]] },
      { z: 1.1, w: 0.58, ht: 0.84, hb: 0.84, cy: 0.54, pts: [[0.00, 0.84], [0.16, 0.80], [0.27, 0.72], [0.40, 0.60], [0.49, 0.41], [0.53, 0.33], [0.58, 0.22], [0.57, 0.00], [0.55, -0.11], [0.54, -0.22], [0.53, -0.33], [0.48, -0.41], [0.40, -0.60], [0.27, -0.72], [0.15, -0.80], [0.00, -0.84]] },
      { z: 0, w: 0.57, ht: 0.85, hb: 0.85, cy: 0.54, pts: [[0.00, 0.85], [0.22, 0.79], [0.38, 0.61], [0.53, 0.33], [0.26, 0.06], [0.57, 0.00], [0.57, -0.02], [0.55, -0.12], [0.51, -0.35], [0.39, -0.61], [0.35, -0.78], [0.20, -0.79], [0.00, -0.85]] },
      { z: -1.1, w: 1.33, ht: 0.85, hb: 0.84, cy: 0.53, pts: [[0.00, 0.85], [0.16, 0.80], [0.35, 0.64], [0.38, 0.61], [0.47, 0.39], [0.49, 0.34], [1.24, 0.27], [1.33, 0.26], [1.25, -0.23], [1.27, -0.55], [1.16, -0.76], [1.04, -0.81], [0.70, -0.82], [0.33, -0.81], [0.16, -0.79], [0.00, -0.84]] },
      { z: -2.2, w: 1.37, ht: 0.86, hb: 0.82, cy: 0.44, pts: [[0.00, 0.86], [0.12, 0.82], [0.25, 0.72], [0.39, 0.53], [0.45, 0.37], [0.70, 0.40], [1.27, 0.36], [1.24, 0.13], [1.37, -0.23], [1.37, -0.49], [1.24, -0.75], [1.03, -0.80], [0.57, -0.82], [0.33, -0.78], [0.12, -0.71], [0.00, -0.75]] },
      { z: -3.3, w: 1.37, ht: 0.82, hb: 0.80, cy: 0.40, pts: [[0.00, 0.82], [0.17, 0.76], [0.32, 0.60], [0.30, 0.38], [0.43, 0.41], [0.80, 0.45], [1.24, 0.37], [1.37, 0.17], [1.37, -0.17], [1.37, -0.45], [1.24, -0.70], [1.02, -0.76], [0.71, -0.80], [0.38, -0.73], [0.17, -0.63], [0.00, -0.69]] },
      { z: -4.4, w: 1.34, ht: 0.72, hb: 0.69, cy: 0.32, pts: [[0.00, 0.72], [0.09, 0.68], [0.21, 0.58], [0.37, 0.47], [0.69, 0.55], [0.95, 0.53], [1.26, 0.38], [1.34, 0.25], [1.34, -0.24], [1.34, -0.36], [1.21, -0.61], [0.88, -0.69], [0.54, -0.67], [0.30, -0.63], [0.07, -0.63], [0.00, -0.68]] },
      { z: -5.5, w: 1.30, ht: 0.61, hb: 0.60, cy: 0.24, pts: [[0.00, 0.61], [0.08, 0.58], [0.18, 0.46], [0.40, 0.55], [0.67, 0.60], [1.13, 0.57], [1.29, 0.33], [1.29, 0.03], [1.30, -0.24], [1.18, -0.48], [0.97, -0.55], [0.79, -0.60], [0.33, -0.54], [0.30, -0.53], [0.06, -0.53], [0.00, -0.56]] },
      { z: -6.6, w: 1.18, ht: 0.54, hb: 0.53, cy: 0.25, pts: [[0.01, 0.39], [0.05, 0.37], [0.21, 0.43], [0.44, 0.50], [0.61, 0.54], [0.90, 0.49], [1.06, 0.35], [1.14, 0.12], [1.18, -0.08], [1.10, -0.30], [0.96, -0.43], [0.63, -0.53], [0.42, -0.51], [0.21, -0.37], [0.08, -0.34], [0.03, -0.36]] },
      { z: -7.15, w: 1.11, ht: 0.51, hb: 0.51, cy: 0.24, pts: [[0.00, 0.27], [0.04, 0.25], [0.19, 0.37], [0.37, 0.47], [0.59, 0.51], [0.79, 0.46], [0.96, 0.36], [1.07, 0.19], [1.11, -0.01], [0.96, -0.36], [0.78, -0.47], [0.57, -0.51], [0.37, -0.47], [0.20, -0.37], [0.05, -0.29], [0.00, -0.29]] },
      { z: -7.3, w: 1.0, ht: .42, hb: .42, y: .25, n: 3 },
    ],
    canopy: { z0: 5.05, z1: 1.6, y: .95, w: .42, h: .66, hb: .1, p: .55, q: .6, frames: [.25] },
    engines: [{ x: .56, y: .25, z: -7.3, r: .46 }, { x: -.56, y: .25, z: -7.3, r: .46 }],
    inlets: [{ rake: [.4, 0], face: .84, st: [
      { z: 1.4, x: .92, y: .3, w: .3, ht: .34, hb: .34, n: 3 }, { z: .7, x: .92, y: .3, w: .3, ht: .34, hb: .34, n: 3 }, { z: -1.0, x: .9, y: .26, w: .32, ht: .36, hb: .36, n: 3 },
      { z: -2.6, x: .7, y: .25, w: .22, ht: .22, hb: .22 }] }],
    extra: [],
    wing: { y: .69, ...pan(1.37, 5.72, -.13, 22, 1.35, 0) },
    lerx: { s0: .5, s1: 1.45, le0: 4.4, le1: -.15, c0: 7.6, c1: 3.0 },
    hstab: { y: .2, anh: 0, ...pan(1.06, 3.6, -5.2, 42, .9, 14) },
    tails: [fin(.95, .71, -20 * D, 2.35, -3.45, 39, .8, 9), fin(-.95, .71, 20 * D, 2.35, -3.45, 39, .8, 9)],
    ventral: false,
    pylonsAt: [[5.78, .69, -2.0], [1.05, -.35, -.6], [1.05, -.35, -3.1], [3.7, .42, -2.0]],
    spine: null,
    gunX: 0, gunY: .72, gunZ: 7.2, cftX: 1.2, cft: [.45, .35, -3.0], tank: { y: -1.2, z: -1.5 }, pod: [1.3, -.7, -.5], irst: [0, -.25, 6.3],
  },
  // JAS 39 Gripen: L 14.1, span 8.4 over the tip rails, LE ~50. Sections measured off a reference model
  // (FlightGear JAS 39) and photos: small slim airframe, side intakes under big close-coupled canards,
  // cropped delta wing with tip rails, tall fin on a long dorsal fillet, one engine, side airbrakes.
  gripen: {
    length: 13.6, fusR: 32,
    // stations measured off the FlightGear JAS 39 (aligned on the wing plane)
    fus: [
      { z: 6.75, w: .02, ht: .02, hb: .02, y: .04 }, { z: 6.3, w: .03, ht: .03, hb: .03, y: .03 },
      { z: 6.0, w: .07, ht: .06, hb: .06, y: .05 },
      { z: 5.5, w: .2, ht: .19, hb: .19, cy: .09, pts: [[0, .28], [.1, .28], [.2, .23], [.2, -.05], [.1, -.09], [0, -.1]] },
      { z: 5.0, w: .31, ht: .31, hb: .31, cy: .14, pts: [[0, .45], [.1, .45], [.2, .42], [.31, .32], [.31, -.04], [.2, -.13], [.1, -.16], [0, -.17]] },
      { z: 4.5, w: .39, ht: .39, hb: .39, cy: .19, pts: [[0, .58], [.1, .58], [.2, .56], [.3, .5], [.39, .4], [.39, -.01], [.3, -.11], [.2, -.17], [.1, -.19], [0, -.2]] },
      { z: 4.0, w: .44, ht: .46, hb: .47, cy: .26, pts: [[0, .72], [.1, .72], [.2, .69], [.3, .65], [.4, .55], [.44, .48], [.44, .03], [.4, -.03], [.3, -.13], [.2, -.18], [.1, -.2], [0, -.21]] },
      { z: 3.0, w: .46, ht: .6, hb: .6, cy: .5, pts: [[0, 1.02], [.2, 1.0], [.3, .95], [.4, .79], [.46, .76], [.46, .04], [.4, -.05], [.3, -.14], [.2, -.18], [.1, -.2], [0, -.21]] },
      { z: 2.0, w: .87, ht: .65, hb: .65, cy: .5, pts: [[0, 1.12], [.2, 1.1], [.3, 1.02], [.4, .82], [.5, .69], [.8, .67], [.87, .65], [.87, .03], [.8, -.02], [.4, -.04], [.3, -.13], [.2, -.17], [0, -.17]] },
      { z: 1.0, w: .9, ht: .74, hb: .74, cy: .53, pts: [[0, 1.25], [.2, 1.21], [.3, 1.11], [.4, .9], [.5, .81], [.8, .77], [.9, .72], [.9, -.02], [.8, -.1], [.3, -.12], [.2, -.18], [.1, -.2], [0, -.21]] },
      { z: 0, w: .89, ht: .7, hb: .71, cy: .5, pts: [[0, 1.2], [.1, 1.13], [.2, 1.08], [.3, 1.04], [.4, .95], [.5, .88], [.7, .86], [.8, .81], [.89, .75], [.89, -.06], [.8, -.14], [.7, -.17], [.2, -.19], [.1, -.2], [0, -.21]] },
      { z: -1.0, w: .86, ht: .7, hb: .7, cy: .49, pts: [[0, 1.19], [.1, 1.17], [.2, 1.09], [.4, 1.01], [.5, .95], [.6, .87], [.8, .79], [.86, .6], [.86, .24], [.75, -.05], [.6, -.18], [.2, -.18], [.1, -.2], [0, -.21]] },
      { z: -2.0, w: .81, ht: .7, hb: .7, cy: .5, pts: [[0, 1.2], [.1, 1.19], [.2, 1.11], [.4, 1.04], [.5, .96], [.6, .87], [.7, .8], [.81, .74], [.81, .23], [.7, .0], [.6, -.13], [.4, -.15], [.2, -.18], [.1, -.2], [0, -.2]] },
      { z: -3.0, w: .77, ht: .7, hb: .7, cy: .51, pts: [[0, 1.21], [.1, 1.2], [.2, 1.12], [.4, 1.05], [.5, .95], [.6, .86], [.7, .79], [.77, .73], [.77, .07], [.7, 0], [.6, -.01], [.5, -.04], [.4, -.11], [.3, -.16], [.1, -.18], [0, -.19]] },
      { z: -4.0, w: .83, ht: .68, hb: .68, cy: .54, pts: [[0, 1.22], [.1, 1.21], [.2, 1.13], [.4, 1.03], [.5, .92], [.6, .83], [.7, .75], [.83, .34], [.83, .23], [.7, .12], [.5, .05], [.4, -.03], [.3, -.1], [.1, -.14], [0, -.14]] },
      { z: -5.0, w: .83, ht: .63, hb: .64, cy: .56, pts: [[0, 1.19], [.1, 1.18], [.2, 1.12], [.4, 1.0], [.5, .89], [.6, .8], [.7, .66], [.8, .58], [.83, .48], [.83, .45], [.8, .3], [.6, .21], [.5, .11], [.4, .05], [.3, -.01], [.2, -.06], [0, -.08]] },
      { z: -5.6, w: .69, ht: .58, hb: .59, cy: .58, pts: [[0, 1.16], [.1, 1.16], [.2, 1.11], [.4, .99], [.5, .89], [.6, .8], [.69, .59], [.69, .34], [.6, .3], [.5, .2], [.4, .11], [.3, .05], [.1, -.01], [0, -.01]] },
      { z: -6.0, w: .45, ht: .56, hb: .56, cy: .6, pts: [[0, 1.15], [.1, 1.14], [.2, 1.09], [.3, 1.04], [.45, .9], [.45, .3], [.3, .12], [.2, .08], [.1, .06], [0, .05]] },
      { z: -6.3, w: .44, ht: .53, hb: .5, y: .62, n: 2.2 }, { z: -6.33, w: .3, ht: .3, hb: .3, y: .64 },
    ],
    canopy: { z0: 3.15, z1: 1.35, y: .84, w: .4, h: .56, hb: .1, p: .55, q: .6, frames: [.2] },
    engines: [{ x: 0, y: .64, z: -5.5, r: .41 }],
    inlets: [{ rake: [-.2, 0], face: .84, st: [
      { z: 2.35, x: .62, y: .38, w: .2, ht: .3, hb: .3, n: 3 }, { z: 1.9, x: .62, y: .38, w: .2, ht: .3, hb: .3, n: 3 }, { z: .5, x: .6, y: .4, w: .2, ht: .28, hb: .28, n: 3 },
      { z: -1.0, x: .45, y: .45, w: .12, ht: .16, hb: .16 }] }],
    extra: [],
    wing: { y: .49, ...pan(.9, 3.72, .12, 52, 1.0, 5) },
    canard: { y: .67, dih: 5 * D, s0: .87, s1: 2.09, le0: 2.1, le1: .1, c0: 1.9, c1: .45 },
    lerx: null,
    hstab: null,
    tails: [fin(0, 1.15, 0, 2.12, -2.4, 57, .6, 20)],
    ventral: false,
    pylonsAt: [[3.86, .49, -3.2], [2.7, .2, -2.6], [1.75, .2, -2.0]],
    spine: null,
    gunX: -.55, gunY: .1, gunZ: .2, cftX: .8, cft: [.35, .3, -2.5], tank: { y: -.85, z: -1.0 }, pod: [1.2, -.4, -1.2], irst: [.15, .95, 3.4],
  },
  // Su-57: L 20.1, span 14.1, LE 49. Sections measured off a reference model (FlightGear T-50) and photos:
  // long flat chined nose, big canopy, wide flat lifting body between widely spaced engine nacelles,
  // raked trapezoidal intakes under the LEVCONs, all-moving canted fins and stabs on tail extensions,
  // long central tail stinger, 3-D vectoring nozzles, main weapon bays between the nacelles.
  su57: {
    length: 20.1, fusR: 44,
    // sections fitted to the FlightGear T-50 mesh (aligned on the wing plane): flat lifting body with the
    // wing at its lower chine, intake trunks and engine nacelles hanging under it, the weapon-bay tunnel
    // between them, and the long tail stinger running on between the nozzles
    fus: [
      { z: 9.6, w: .02, ht: .02, hb: .02, y: .2 }, { z: 9.2, w: .05, ht: .05, hb: .05, y: .2 },
      { z: 8.5, w: .37, ht: .31, hb: .3, cy: .22, pts: [[0, .53], [.15, .53], [.3, .48], [.37, .42], [.37, .05], [.3, -.02], [.15, -.08], [0, -.08]] },
      { z: 7.5, w: .6, ht: .48, hb: .47, cy: .33, pts: [[0, .81], [.15, .8], [.3, .77], [.45, .69], [.6, .52], [.6, .11], [.45, -.07], [.3, -.13], [.15, -.14], [0, -.14]] },
      { z: 6.5, w: .78, ht: .6, hb: .5, cy: .4, pts: [[0, 1.0], [.3, .99], [.45, .95], [.6, .91], [.78, .54], [.78, .26], [.6, -.08], [.45, -.12], [.15, -.13], [0, -.13]] },
      { z: 5.5, w: .87, ht: .7, hb: .5, cy: .45, pts: [[0, 1.1], [.3, 1.09], [.6, 1.05], [.75, .98], [.87, .7], [.87, .34], [.75, .07], [.6, -.07], [.3, -.08], [0, -.08]] },
      { z: 4.5, w: .95, ht: .8, hb: .6, cy: .6, pts: [[0, 1.35], [.3, 1.34], [.6, 1.3], [.75, 1.17], [.9, .84], [.95, .73], [.95, .45], [.9, .33], [.75, .05], [.6, -.01], [.3, -.01], [0, -.01]] },
      { z: 3.5, w: 1.02, ht: .85, hb: .85, cy: .85, pts: [[0, 1.69], [.3, 1.67], [.45, 1.62], [.6, 1.48], [.75, 1.27], [.9, 1.01], [1.02, .79], [1.02, .58], [.9, .35], [.75, .09], [.6, .05], [0, .05]] },
      { z: 2.5, w: 1.15, ht: .8, hb: .8, cy: .85, pts: [[0, 1.62], [.3, 1.6], [.45, 1.56], [.6, 1.48], [.75, 1.33], [.9, 1.17], [1.05, 1.0], [1.15, .89], [1.15, .6], [1.05, .6], [.9, .46], [.75, .15], [.6, .11], [0, .11]] },
      { z: 1.5, w: 2.55, ht: .7, hb: .7, cy: .86, pts: [[0, 1.55], [.3, 1.54], [.6, 1.48], [.75, 1.4], [.9, 1.28], [1.2, 1.03], [1.5, .91], [1.8, .85], [2.1, .79], [2.55, .69], [2.55, .58], [2.1, .54], [1.5, .53], [1.05, .48], [.9, .37], [.75, .25], [.6, .17], [0, .17]] },
      { z: .5, w: 2.6, ht: .63, hb: 1.0, cy: .85, pts: [[0, 1.48], [.6, 1.46], [.75, 1.42], [.9, 1.36], [1.2, 1.17], [1.5, 1.01], [1.8, .95], [2.1, .89], [2.6, .79], [2.6, .42], [2.25, .48], [1.95, .15], [1.35, -.06], [.9, -.15], [.75, -.15], [.62, 0], [.6, .23], [0, .23]] },
      { z: -1, w: 2.6, ht: .55, hb: 1.1, cy: .86, pts: [[0, 1.41], [1.05, 1.39], [1.2, 1.34], [1.5, 1.18], [1.8, 1.07], [2.1, 1.01], [2.6, .92], [2.6, .38], [2.25, .48], [1.95, .2], [1.8, -.19], [1.5, -.24], [1.05, -.22], [.9, -.21], [.75, -.09], [.62, .2], [.6, .31], [0, .31]] },
      { z: -2.5, w: 2.6, ht: .57, hb: .96, cy: .87, pts: [[0, 1.36], [.75, 1.37], [.9, 1.41], [1.2, 1.44], [1.35, 1.43], [1.5, 1.38], [1.8, 1.25], [2.1, 1.13], [2.6, 1.02], [2.6, .56], [2.25, .55], [1.95, .3], [1.65, -.07], [1.35, -.09], [1.05, -.08], [.9, -.03], [.75, .24], [.6, .39], [0, .39]] },
      { z: -4, w: 2.6, ht: .64, hb: .84, cy: .9, pts: [[0, 1.33], [.75, 1.35], [.9, 1.41], [1.2, 1.53], [1.5, 1.54], [1.65, 1.49], [1.8, 1.41], [2.1, 1.27], [2.6, 1.12], [2.6, .71], [2.25, .65], [2.1, .45], [1.95, .27], [1.8, .14], [1.5, .06], [1.2, .06], [1.05, .07], [.9, .16], [.75, .45], [.6, .47], [0, .47]] },
      { z: -5.5, w: 2.6, ht: .68, hb: .73, cy: .95, pts: [[0, 1.35], [.75, 1.36], [.9, 1.44], [1.2, 1.59], [1.5, 1.63], [1.8, 1.54], [1.95, 1.44], [2.1, 1.33], [2.6, 1.3], [2.6, .83], [2.1, .76], [1.95, .48], [1.8, .33], [1.5, .23], [1.2, .23], [1.05, .27], [.9, .37], [.75, .58], [.6, .55], [0, .55]] },
      { z: -6.5, w: 2.45, ht: .57, hb: .68, cy: 1.0, pts: [[0, 1.38], [.75, 1.35], [.9, 1.4], [1.2, 1.54], [1.5, 1.57], [1.8, 1.48], [1.95, 1.37], [2.45, 1.36], [2.45, .92], [2.1, .88], [1.95, .59], [1.8, .42], [1.5, .33], [1.2, .33], [1.05, .38], [.9, .52], [.75, .66], [.6, .62], [0, .62]] },
      { z: -7.3, w: 2.05, ht: .43, hb: .65, cy: 1.04, pts: [[0, 1.4], [.6, 1.39], [.75, 1.31], [.9, 1.33], [1.2, 1.45], [1.5, 1.47], [1.8, 1.37], [1.95, 1.27], [2.05, 1.2], [2.05, .91], [1.95, .64], [1.8, .47], [1.5, .39], [1.2, .41], [1.05, .46], [.9, .6], [.75, .7], [.6, .67], [0, .67]] },
      // tail stinger between the nozzles
      { z: -7.75, w: .72, ht: .36, hb: .36, y: 1.06, n: 2.6 }, { z: -8.5, w: .56, ht: .34, hb: .34, y: 1.1, n: 2.6 }, { z: -9.2, w: .48, ht: .3, hb: .3, y: 1.15, n: 2.4 },
      { z: -9.8, w: .3, ht: .22, hb: .22, y: 1.2 }, { z: -10.3, w: .1, ht: .08, hb: .08, y: 1.27 }, { z: -10.45, w: .02, ht: .02, hb: .02, y: 1.28 },
    ],
    canopy: { z0: 6.75, z1: 3.3, y: 1.02, w: .6, h: .64, hb: .1, p: .6, q: .6, frames: [.3] },
    engines: [{ x: 1.42, y: .93, z: -7.45, r: .5 }, { x: -1.42, y: .93, z: -7.45, r: .5 }],
    inlets: [{ rake: [-.5, .2], face: .86, st: [
      { z: 1.35, x: 1.45, y: .12, w: .42, ht: .32, hb: .3, n: 4 }, { z: .7, x: 1.45, y: .12, w: .42, ht: .32, hb: .3, n: 4 }, { z: -1.5, x: 1.5, y: .17, w: .4, ht: .3, hb: .3, n: 4 },
      { z: -3.5, x: 1.52, y: .3, w: .3, ht: .25, hb: .25, n: 3 }] }],
    extra: [],
    wing: { y: .86, ...pan(2.6, 7.15, -.22, 49, 1.4, 0) },
    lerx: null,
    hstab: { y: 1.06, anh: 0, ...pan(2.1, 5.1, -7.4, 25, .6, -18) },
    tails: [fin(2.55, 1.3, -24 * D, 2.05, -5.45, 39, .85, -10), fin(-2.55, 1.3, 24 * D, 2.05, -5.45, 39, .85, -10)],
    ventral: false,
    pylonsAt: [[.5, .25, -.5, 'bay'], [.3, .3, -1.8, 'bay'], [.3, .4, -4.0, 'bay']],
    bayAt: [[.55, null, -.8, 'main'], [.3, null, -2.0, 'main'], [.3, null, -3.6, 'main']], // tandem main bays between the nacelles
    spine: null,
    gunX: 1.1, gunY: .95, gunZ: 3.0, cftX: 1.6, cft: [.5, .9, -5.0], tank: { y: -.75, z: -2.0 }, pod: [1.42, -.45, -.5], irst: [.3, .95, 7.0],
  },
  // F-15C: L 19.43, span 13.05, LE 45. Sections measured off a reference model (FlightGear F-15C) and
  // photos: long pointed radome, tall bubble canopy, big raked box intakes beside the cockpit, broad flat
  // body over two close-set engines, twin vertical fins on flat booms that carry the stabs past the nozzles.
  f15: {
    length: 19.5, fusR: 36,
    fus: [
      { z: 9.75, w: .03, ht: .03, hb: .03, y: .05 },
      { z: 9.3, w: 0.20, ht: 0.20, hb: 0.20, cy: 0.05, pts: [[.0, .2], [.04, .2], [.08, .18], [.11, .17], [.14, .14], [.17, .11], [.19, .08], [.2, .04], [.2, -.0], [.18, -.08], [.17, -.11], [.14, -.14], [.11, -.17], [.08, -.19], [.04, -.2], [.0, -.2]] },
      { z: 8.5, w: 0.42, ht: 0.44, hb: 0.44, cy: 0.13, pts: [[.0, .44], [.08, .43], [.16, .41], [.24, .37], [.3, .32], [.36, .25], [.42, .09], [.42, .01], [.42, -.08], [.39, -.16], [.35, -.24], [.3, -.31], [.24, -.36], [.16, -.4], [.08, -.43], [.0, -.44]] },
      { z: 7.5, w: 0.57, ht: 0.61, hb: 0.61, cy: 0.25, pts: [[.0, .61], [.11, .6], [.22, .56], [.32, .51], [.41, .44], [.49, .34], [.56, .15], [.57, -.0], [.53, -.23], [.48, -.34], [.4, -.43], [.32, -.51], [.22, -.56], [.11, -.6], [.0, -.61]] },
      { z: 6.5, w: 0.64, ht: 0.72, hb: 0.72, cy: 0.37, pts: [[0, .72], [.06, .72], [.14, .71], [.27, .66], [.38, .6], [.48, .51], [.56, .4], [.61, .25], [.63, .11], [.64, -.03], [.62, -.2], [.59, -.33], [.48, -.52], [.38, -.61], [.26, -.67], [.13, -.71], [.0, -.72]] },
      { z: 5.5, w: 0.64, ht: 0.66, hb: 0.66, cy: 0.32, pts: [[0, .66], [.52, .66], [.57, .53], [.6, .4], [.63, .27], [.64, .08], [.63, -.1], [.61, -.23], [.57, -.35], [.49, -.46], [.39, -.54], [.27, -.61], [.15, -.65], [.0, -.66]] },
      { z: 4.5, w: 0.64, ht: 0.68, hb: 0.68, cy: 0.35, pts: [[0, .68], [.48, .68], [.57, .49], [.61, .33], [.63, .2], [.64, .01], [.62, -.14], [.56, -.39], [.48, -.49], [.38, -.58], [.26, -.65], [.18, -.68], [0, -.68]] },
      { z: 3.5, w: 0.64, ht: 0.74, hb: 0.74, cy: 0.39, pts: [[0, .74], [.44, .74], [.51, .55], [.58, .37], [.61, .25], [.64, .13], [.63, -.12], [.61, -.24], [.58, -.37], [.52, -.49], [.38, -.64], [.26, -.71], [.18, -.74], [0, -.74]] },
      { z: 2.5, w: 1.55, ht: 0.87, hb: 0.87, cy: 0.48, pts: [[0, .87], [.26, .87], [.3, .85], [.44, .6], [.51, .43], [.55, .36], [.61, .16], [1.55, .18], [.63, -.06], [.71, -.22], [.6, -.41], [.56, -.54], [.48, -.66], [.29, -.8], [.14, -.86], [.0, -.87]] },
      { z: 1.5, w: 1.54, ht: 0.92, hb: 0.92, cy: 0.41, pts: [[.0, .92], [.1, .91], [.27, .83], [.42, .61], [.49, .44], [.93, .45], [1.54, .45], [1.51, .09], [1.54, -.22], [1.5, -.67], [1.53, -.88], [.95, -.92], [.75, -.92], [.26, -.75], [.14, -.79], [.0, -.81]] },
      { z: 0.5, w: 1.55, ht: 0.90, hb: 0.90, cy: 0.32, pts: [[.0, .9], [.12, .88], [.27, .8], [.38, .63], [.71, .58], [.81, .53], [1.55, .58], [1.55, -.15], [1.48, -.53], [1.53, -.85], [.81, -.74], [.7, -.9], [.32, -.65], [.14, -.77], [.0, -.79]] },
      { z: -1.0, w: 1.55, ht: 0.76, hb: 0.73, cy: 0.12, pts: [[0, .71], [.06, .71], [.18, .71], [.67, .76], [1.55, .75], [1.19, .29], [1.55, .0], [1.31, -.02], [1.54, -.68], [1.53, -.71], [.53, -.73], [.09, -.65], [.06, -.65], [0, -.65]] },
      { z: -2.5, w: 1.53, ht: 0.75, hb: 0.75, cy: 0.09, pts: [[.0, .75], [.15, .73], [.64, .72], [.93, .71], [1.51, .69], [1.13, .31], [1.24, .03], [1.53, -.29], [1.52, -.67], [1.51, -.7], [.81, -.75], [.47, -.75], [.39, -.67], [.19, -.64], [.03, -.64]] },
      { z: -4.0, w: 1.50, ht: 0.72, hb: 0.73, cy: 0.08, pts: [[.03, .6], [.3, .62], [.6, .72], [.94, .7], [1.35, .62], [1.5, -.1], [1.47, -.48], [1.45, -.69], [.69, -.73], [.39, -.73], [.16, -.63], [.03, -.63]] },
      { z: -5.5, w: 1.47, ht: 0.70, hb: 0.73, cy: 0.07, pts: [[.01, .41], [.15, .47], [.33, .63], [.51, .7], [.86, .7], [1.19, .54], [1.28, .42], [1.47, -.12], [1.32, -.58], [1.25, -.66], [.82, -.73], [.42, -.71], [.34, -.68], [.1, -.45], [.01, -.45]] },
      { z: -6.5, w: 1.54, ht: 0.67, hb: 0.68, cy: 0.06, pts: [[.01, .25], [.08, .27], [.23, .5], [.56, .67], [.88, .66], [1.07, .59], [1.23, .45], [1.54, .32], [1.41, -.11], [1.27, -.43], [1.18, -.55], [.84, -.68], [.6, -.68], [.3, -.56], [0, -.56]] },
      { z: -7.0, w: 1.36, ht: .62, hb: .62, y: .05, n: 3 },
    ],
    canopy: { z0: 6.5, z1: 1.9, y: 1.0, w: .54, h: .88, hb: .1, p: .62, q: .55, frames: [.25] }, // longer, fuller aft (FG F-15C)
    engines: [{ x: .71, y: .05, z: -7.1, r: .62 }, { x: -.71, y: .05, z: -7.1, r: .62 }],
    inlets: [{ rake: [1.7, 0], face: .84, st: [
      { z: 3.1, x: 1.12, y: .29, w: .43, ht: .56, hb: .56, n: 5 }, { z: 2.3, x: 1.12, y: .29, w: .43, ht: .56, hb: .56, n: 5 }, { z: .5, x: 1.12, y: .2, w: .42, ht: .55, hb: .5, n: 4 },
      { z: -1.5, x: 1.0, y: .1, w: .4, ht: .5, hb: .5, n: 3.4 }, { z: -3.0, x: .9, y: .05, w: .3, ht: .4, hb: .4 }] }],
    extra: [{ mirror: true, st: [{ z: -2.6, x: 1.78, y: .2, w: .05, ht: .05, hb: .05 }, { z: -3.6, x: 1.78, y: .22, w: .16, ht: .28, hb: .2, n: 3 }, { z: -8.2, x: 1.79, y: .2, w: .14, ht: .26, hb: .22, n: 3 },
      { z: -9.1, x: 1.79, y: .05, w: .1, ht: .1, hb: .08 }, { z: -9.4, x: 1.79, y: 0, w: .03, ht: .03, hb: .03 }] }],
    wing: { y: .55, ...pan(1.8, 6.25, .05, 42, 1.05, -4) },
    lerx: null,
    hstab: { y: .03, anh: 0, ...pan(1.85, 4.2, -6.6, 44, .55, -7) },
    tails: [fin(1.78, .62, 0, 2.85, -5.5, 38, .82, -2), fin(-1.78, .62, 0, 2.85, -5.5, 38, .82, -2)],
    ventral: false,
    pylonsAt: [[3.2, .3, -2.2], [1.45, -.62, -.4], [1.45, -.62, -3.2], [2.35, .2, -1.8]],
    spine: null,
    gunX: -1.75, gunY: .62, gunZ: 1.9, cftX: 1.6, cft: [.5, .3, -2.0], tank: { y: -1.45, z: -1.5 }, pod: [1.2, -1.05, -.5], irst: [0, .9, 6.9],
  },
};

// Su-30MKI: the Su-27 airframe (borei) with a two-seat canopy, canards on the LERX roots (measured off
// the FlightGear Su-37 model) and thrust-vectoring nozzles.
JET_CFG.su30 = {
  ...JET_CFG.borei,
  canopy: { z0: 8.1, z1: 3.3, y: .72, w: .5, h: .62, hb: .3, p: .62, q: .5, frames: [.2, .5, .78] },
  spine: [{ z: 4.6, w: .5, ht: .52, hb: .1, y: .72 }, { z: 3.2, w: .72, ht: .32, hb: .1, y: .7 }, { z: 1.6, w: .8, ht: .18, hb: .1, y: .68 }, { z: 0, w: .7, ht: .1, hb: .1, y: .5 }, { z: -2.5, w: .5, ht: .06, hb: .06, y: .25 }, { z: -5, w: .3, ht: .04, hb: .04, y: .1 }],
  canard: { y: .28, dih: 0, s0: 1.75, s1: 3.25, le0: 2.8, le1: 1.55, c0: 2.1, c1: .7 },
};
// Su-35S: the Su-27 airframe (borei) reworked: no canards and no dorsal airbrake (the fins brake), a
// bigger radome for the Irbis set, a longer thicker tail stinger, square-tipped fins, 3-D vectoring nozzles.
JET_CFG.su35 = {
  ...JET_CFG.borei,
  fus: JET_CFG.borei.fus.map((q, i, a) => i === 1 ? { ...q, w: .5, ht: .5, hb: .52 } : i === a.length - 2 ? { ...q, z: -8.6, w: .52, ht: .36, hb: .36 } : i === a.length - 1 ? { ...q, z: -10.6, w: .14, ht: .12, hb: .12 } : q),
  tails: [fin(2.12, .15, 0, 3.2, -3.0, 40, .95, -8), fin(-2.12, .15, 0, 3.2, -3.0, 40, .95, -8)],
  spine: [{ z: 5.6, w: .45, ht: .5, hb: .1, y: .72 }, { z: 4.0, w: .72, ht: .32, hb: .1, y: .7 }, { z: 2.0, w: .85, ht: .22, hb: .1, y: .68 }, { z: 0, w: .75, ht: .14, hb: .1, y: .5 }, { z: -2.5, w: .55, ht: .08, hb: .06, y: .25 }, { z: -5, w: .3, ht: .04, hb: .04, y: .1 }],
  irst: [-.3, .64, 8.4],
};
// J-10C: L 16.9, span 9.75, LE ~55. Likeness pass (published drawings + photos, no 3-D reference): pointed
// radome, bubble canopy over a dorsal spine, big chin DSI intake with its bump just ahead of the lip,
// close-coupled canards on the intake shoulders behind the cockpit, cropped delta wing set low,
// one tall fin, two splayed ventral fins under the tail, single AL-31/WS-10 nozzle.
JET_CFG.j10 = {
  length: 16.9,
  fus: [
    { z: 8.3, w: .03, ht: .03, hb: .03, y: 0 }, { z: 7.6, w: .28, ht: .28, hb: .28, y: .02 }, { z: 6.6, w: .48, ht: .46, hb: .46, y: .05 },
    { z: 5.4, w: .62, ht: .55, hb: .5, y: .08 }, ch({ z: 4.2, w: .7, ht: .6, hb: .55, y: .1, nx: 2.2, ny: 1.6, nyb: 1.8 }), ch({ z: 3.0, w: .76, ht: .6, hb: .6, y: .12, nx: 2.4, ny: 1.4, nyb: 2 }),
    ch({ z: 1.5, w: .86, ht: .62, hb: .68, y: .12, nx: 2.6, ny: 1.3, nyb: 2.4 }), ch({ z: 0, w: .9, ht: .62, hb: .72, y: .1, nx: 2.8, ny: 1.3, nyb: 2.6 }),
    { z: -2.0, w: .86, ht: .6, hb: .7, y: .1, nx: 2.6, ny: 1.6, nyb: 2.4 }, { z: -4.0, w: .78, ht: .58, hb: .62, y: .1 }, { z: -6.0, w: .66, ht: .56, hb: .56, y: .12 },
    { z: -7.4, w: .58, ht: .55, hb: .55, y: .12, n: 2 },
  ],
  canopy: { z0: 5.75, z1: 2.9, y: .62, w: .42, h: .56, hb: .1, p: .62, q: .5, frames: [.22] },
  engines: [{ x: 0, y: .12, z: -7.4, r: .55 }],
  inlets: [{ center: true, rake: [.45, 0], face: .82, chev: .9, bump: { x: 0, y: -.42, z: 2.75, rx: .32, ry: .16, rz: .75 }, st: [
    { z: 2.3, w: .66, ht: .36, hb: .4, y: -.78, n: 2.6 }, { z: 1.6, w: .66, ht: .36, hb: .4, y: -.76, n: 2.6 }, { z: -.5, w: .62, ht: .36, hb: .34, y: -.68, n: 3 },
    { z: -2.6, w: .48, ht: .3, hb: .22, y: -.58 }, { z: -3.8, w: .15, ht: .1, hb: .05, y: -.45 }] }],
  extra: [],
  wing: { y: -.12, ...pan(.75, 4.87, .7, 55, 1.05, 0) },
  canard: { y: .05, dih: -4 * D, s0: .72, s1: 2.45, le0: 2.95, le1: 1.55, c0: 1.65, c1: .55 },
  lerx: null,
  hstab: null,
  tails: [fin(0, .72, 0, 2.55, -3.85, 52, .95, 14)],
  ventral: { x: .42, y: -.5, s1: .72, le0: -5.0, le1: -5.6, c0: 1.5, c1: .8, splay: .45 },
  pylonsAt: [[3.7, -.14, -3.6], [2.7, -.18, -2.7], [1.7, -.22, -1.8]],
  spine: [{ z: 3.2, w: .22, ht: .32, hb: .1, y: .58 }, { z: 2.0, w: .34, ht: .3, hb: .1, y: .58 }, { z: -1.0, w: .36, ht: .24, hb: .1, y: .56 }, { z: -3.6, w: .3, ht: .14, hb: .1, y: .55 }, { z: -5.4, w: .18, ht: .05, hb: .05, y: .55 }],
  gunX: -.55, gunY: -.55, gunZ: .6, cftX: .9, cft: [.45, .3, -3.5], tank: { y: -1.35, z: -1.5 }, pod: [.7, -1.0, 0], irst: [.25, .66, 5.9],
};
// Mirage 5: the Mirage III airframe the 2000 grew from: the same tailless delta layout, but a long slim
// radar-less nose ahead of the cockpit, a thinner 60-deg wing (span 8.22 m) and no fly-by-wire refinements.
// Derived from the 2000 stations (forebody stretched 30% and slimmed), checked against the FlightGear Mirage III.
JET_CFG.mirage5 = (() => {
  const M = JET_CFG.m2k, st = z => 2.5 + (z - 2.5) * 1.3, slim = z => z > 4 ? .82 : 1;
  const fus = M.fus.map(q => q.z <= 2.5 ? q : { ...q, z: st(q.z), w: q.w * slim(q.z), ht: q.ht * slim(q.z), hb: q.hb * slim(q.z),
    ...(q.pts ? { pts: q.pts.map(([x, y]) => [x * slim(q.z), (y - (q.cy ?? 0)) * slim(q.z) + (q.cy ?? 0)]) } : {}) });
  return { ...M, length: 15.55, fus, canopy: { ...M.canopy, z0: st(M.canopy.z0) - .1, z1: 1.2, h: .58 },
    wing: { y: .05, ...pan(.85, 4.11, 1.2, 60, .5, 0) }, tails: [fin(0, 1.05, 0, 2.5, -2.5, 55, .8, 25)], probe: null,
    irst: null, pylonsAt: [[2.7, -.2, -2.5], [1.0, -.25, -1.5], [.5, -.4, .8]] };
})();
// A-10C Thunderbolt II: L 16.26, span 17.53. Measured off the FlightGear A-10 (sections, pods, tail): slab-sided
// fuselage built around the gun, bubble canopy far forward, straight low wing with 6 deg dihedral and the main
// gear in pods ahead of it, two TF34 fans in nacelles on the aft fuselage, H-tail with twin fins.
JET_CFG.a10 = {
  length: 16.26,
  fus: [
    { z: 8.12, w: .05, ht: .05, hb: .05, y: -.03 }, { z: 7.9, w: .17, ht: .2, hb: .2, y: -.03 }, { z: 7.5, w: .42, ht: .47, hb: .46, y: .06, n: 2.2 },
    { z: 7.0, w: .58, ht: .62, hb: .62, y: .12, n: 2.6 }, { z: 6.3, w: .66, ht: .7, hb: .7, y: .22, n: 2.8 }, { z: 5.0, w: .7, ht: .72, hb: .71, y: .26, n: 3 },
    { z: 3.5, w: .72, ht: .95, hb: .8, y: .4, n: 3 }, { z: 2.5, w: .7, ht: .94, hb: .94, y: .57, n: 3 }, { z: .5, w: .69, ht: .82, hb: .82, y: .54, n: 3 },
    { z: -1.5, w: .64, ht: .7, hb: .7, y: .53, n: 2.8 }, { z: -3.5, w: .57, ht: .58, hb: .58, y: .5, n: 2.6 }, { z: -5.5, w: .51, ht: .49, hb: .49, y: .52, n: 2.4 },
    { z: -6.5, w: .45, ht: .46, hb: .46, y: .61, n: 2.2 }, { z: -7.3, w: .39, ht: .39, hb: .39, y: .61 }, { z: -8.0, w: .24, ht: .2, hb: .2, y: .53 }, { z: -8.16, w: .06, ht: .05, hb: .05, y: .53 },
  ],
  canopy: { z0: 6.55, z1: 3.3, y: .92, w: .5, h: .8, hb: .1, p: .6, q: .45, frames: [.38] },
  engines: [{ x: 1.45, y: 1.2, z: -4.96, r: .5, len: .55 }, { x: -1.45, y: 1.2, z: -4.96, r: .5, len: .55 }],
  // TF34 nacelles: the inlet code gives the open fan face; trunk = nacelle casing
  inlets: [{ rake: [0, 0], face: .86, chev: .5, st: [
    { z: -1.46, x: 1.45, y: 1.2, w: .72, ht: .76, hb: .76, n: 2 }, { z: -1.9, x: 1.45, y: 1.2, w: .8, ht: .82, hb: .82, n: 2 }, { z: -3.6, x: 1.45, y: 1.2, w: .78, ht: .8, hb: .8, n: 2 },
    { z: -4.6, x: 1.45, y: 1.2, w: .66, ht: .68, hb: .68, n: 2 }, { z: -4.96, x: 1.45, y: 1.2, w: .56, ht: .56, hb: .56, n: 2 }] }],
  extra: [
    { mirror: true, st: [ // main-gear pods ahead of the wing
      { z: 2.75, x: 2.75, y: -.2, w: .05, ht: .05, hb: .05 }, { z: 2.3, x: 2.75, y: -.2, w: .3, ht: .35, hb: .4 }, { z: 1.2, x: 2.75, y: -.18, w: .36, ht: .45, hb: .5, n: 2.4 },
      { z: -.4, x: 2.75, y: -.12, w: .34, ht: .4, hb: .4, n: 2.4 }, { z: -1.26, x: 2.75, y: -.05, w: .12, ht: .15, hb: .12 }] },
    { mirror: true, st: [ // nacelle pylons onto the fuselage
      { z: -2.0, x: .72, y: 1.0, w: .04, ht: .04, hb: .04 }, { z: -2.4, x: .72, y: 1.0, w: .12, ht: .3, hb: .3 }, { z: -4.2, x: .72, y: 1.0, w: .12, ht: .3, hb: .3 }, { z: -4.7, x: .72, y: 1.0, w: .04, ht: .1, hb: .1 }] },
  ],
  wing: { y: -.15, dih: 6 * D, t0: .065, ...pan(.6, 8.75, 1.24, 5, 2.05, -2.5) },
  lerx: null,
  hstab: { y: .4, anh: 0, ...pan(.35, 2.95, -6.06, 3, 1.9, 0) },
  tails: [fin(2.95, -.3, 0, 3.1, -5.8, 8, 1.95, -2), fin(-2.95, -.3, 0, 3.1, -5.8, 8, 1.95, -2)],
  ventral: false,
  pylonsAt: [[7.0, .38, -.4], [5.7, .24, -.3], [4.4, .1, -.2], [3.5, .01, -.1], [1.5, -.25, -.2]],
  gear: { mx: 2.75, mz: .7 },
  spine: null,
  gunX: .1, gunY: -.3, gunZ: 7.75, cftX: .7, cft: [.6, -1, -3], tank: { y: -1.0, z: .5 }, pod: [3.5, -.55, .8], irst: null,
};
// Su-25 Frogfoot: L 15.33, span 14.36. Measured off the FlightGear Su-25 (sections, nacelles, tail): narrow tall
// slab-sided fuselage, armoured cockpit with a small framed canopy, two R-95 engines in long nacelles hung on the
// fuselage sides under a shoulder wing (slight anhedral) ending in split-airbrake pods, swept fin, small dihedral stabs.
JET_CFG.su25 = {
  length: 15.33,
  fus: [
    { z: 7.7, w: .04, ht: .04, hb: .04, y: -.1 }, { z: 7.6, w: .2, ht: .14, hb: .14, y: -.12 }, { z: 7.2, w: .35, ht: .31, hb: .32, y: -.13 },
    { z: 6.5, w: .5, ht: .48, hb: .47, y: -.12, n: 2.2 }, { z: 5.5, w: .54, ht: .55, hb: .57, y: -.13, n: 2.6 }, { z: 4.5, w: .55, ht: .6, hb: .6, y: -.15, n: 2.8 },
    { z: 3.5, w: .55, ht: .77, hb: .71, y: -.1, n: 2.8 }, { z: 2.5, w: .54, ht: .96, hb: .95, y: .1, n: 2.8 }, { z: 1.0, w: .49, ht: .94, hb: .95, y: .02, n: 2.8 },
    { z: -.5, w: .46, ht: .92, hb: .92, y: -.06, n: 2.8 }, { z: -2.5, w: .44, ht: .79, hb: .79, y: -.065, n: 2.6 }, { z: -3.5, w: .41, ht: .68, hb: .68, y: -.02, n: 2.4 },
    { z: -4.5, w: .36, ht: .55, hb: .55, y: .02 }, { z: -5.5, w: .33, ht: .42, hb: .42, y: .07 }, { z: -6.5, w: .29, ht: .3, hb: .3, y: .11 }, { z: -7.1, w: .2, ht: .17, hb: .17, y: .13 }, { z: -7.2, w: .05, ht: .04, hb: .04, y: .13 },
  ],
  canopy: { z0: 6.0, z1: 3.2, y: .42, w: .42, h: .58, hb: .1, p: .6, q: .45, frames: [.3, .62] },
  engines: [{ x: .8, y: -.6, z: -3.55, r: .3, len: .5 }, { x: -.8, y: -.6, z: -3.55, r: .3, len: .5 }],
  inlets: [{ rake: [0, 0], face: .84, chev: .6, st: [
    { z: 2.86, x: .94, y: -.05, w: .32, ht: .36, hb: .36, n: 2.2 }, { z: 2.5, x: .94, y: -.07, w: .44, ht: .55, hb: .56, n: 2.4 }, { z: 1.0, x: .89, y: -.06, w: .41, ht: .62, hb: .62, n: 2.6 },
    { z: 0, x: .91, y: -.08, w: .44, ht: .64, hb: .64, n: 2.6 }, { z: -1.0, x: .91, y: -.31, w: .5, ht: .71, hb: .71, n: 2.6 }, { z: -2.0, x: .9, y: -.42, w: .51, ht: .62, hb: .63, n: 2.4 },
    { z: -3.0, x: .83, y: -.55, w: .47, ht: .41, hb: .41, n: 2.2 }, { z: -3.55, x: .8, y: -.6, w: .4, ht: .32, hb: .32 }] }],
  extra: [{ mirror: true, st: [ // wingtip pods: split airbrakes at the back
    { z: -.05, x: 7.3, y: -.12, w: .04, ht: .04, hb: .04 }, { z: -.4, x: 7.3, y: -.12, w: .16, ht: .18, hb: .2 }, { z: -2.2, x: 7.3, y: -.12, w: .18, ht: .2, hb: .22 }, { z: -2.55, x: 7.3, y: -.12, w: .05, ht: .05, hb: .05 }] }],
  wing: { y: .3, dih: -2.5 * D, ...pan(1.0, 7.15, 1.46, 21, 1.0, 0) },
  lerx: null,
  hstab: { y: .33, anh: 5 * D, ...pan(.2, 2.5, -4.46, 25, .9, -3) },
  tails: [fin(0, .55, 0, 2.55, -3.3, 33, .9, -12)],
  ventral: false,
  pylonsAt: [[6.4, -.15, -1.0], [5.3, -.1, -.8], [4.3, -.06, -.6], [3.3, -.01, -.4], [2.3, .03, -.25]],
  spine: null,
  gunX: -.3, gunY: -.62, gunZ: 5.0, cftX: .6, cft: [.5, -1, -3], tank: { y: -1.1, z: -.5 }, pod: [2.3, -.4, .2], irst: null,
};
// Harrier GR.3: L 13.9, span 7.7. Measured off the FlightGear Harrier (sections, wing, tail): pointed nose, high
// bubble canopy between big semicircular intakes, Pegasus vectoring nozzles on the fuselage sides (two each side),
// shoulder wing with strong anhedral and outrigger wheels at the tips, anhedral tailplane, swept fin with fillet.
JET_CFG.harrier = {
  length: 12.9,
  fus: [
    { z: 6.45, w: .04, ht: .04, hb: .04, y: -.25 }, { z: 6.4, w: .2, ht: .15, hb: .15, y: -.24 }, { z: 6.0, w: .43, ht: .5, hb: .52, y: -.27 },
    { z: 5.5, w: .42, ht: .52, hb: .51, y: -.3 }, { z: 4.6, w: .45, ht: .58, hb: .52, y: -.3, n: 2.2 }, { z: 4.0, w: .58, ht: .69, hb: .7, y: -.12, n: 2.3 },
    { z: 3.0, w: .62, ht: .83, hb: .82, y: -.03, n: 2.4 }, { z: 2.0, w: .64, ht: .83, hb: .83, y: .02, n: 2.4 }, { z: 1.0, w: .62, ht: .8, hb: .81, y: .03, n: 2.4 },
    { z: 0, w: .67, ht: .75, hb: .75, y: .03, n: 2.4 }, { z: -1.0, w: .61, ht: .68, hb: .68, y: .05, n: 2.2 }, { z: -2.0, w: .57, ht: .66, hb: .66, y: .06 },
    { z: -3.0, w: .48, ht: .62, hb: .62, y: .1 }, { z: -4.0, w: .34, ht: .53, hb: .53, y: .19 }, { z: -5.0, w: .22, ht: .43, hb: .43, y: .27 },
    { z: -5.5, w: .19, ht: .19, hb: .19, y: .5 }, { z: -6.3, w: .13, ht: .13, hb: .13, y: .5 }, { z: -6.45, w: .04, ht: .04, hb: .04, y: .5 },
  ],
  canopy: { z0: 5.87, z1: 3.28, y: .2, w: .43, h: .76, hb: .12, p: .55, q: .5, frames: [.3] },
  // Pegasus nozzles, two per side (cold front pair, hot rear pair)
  engines: [{ x: .95, y: -.35, z: 1.3, r: .28, len: .45 }, { x: -.95, y: -.35, z: 1.3, r: .28, len: .45 },
    { x: .95, y: -.35, z: -.75, r: .28, len: .45 }, { x: -.95, y: -.35, z: -.75, r: .28, len: .45 }],
  inlets: [{ rake: [-.15, 0], face: .84, chev: .5, st: [
    { z: 4.24, x: .78, y: -.05, w: .32, ht: .6, hb: .6, n: 2 }, { z: 3.5, x: .8, y: -.05, w: .36, ht: .76, hb: .78, n: 2.2 }, { z: 2.5, x: .78, y: -.03, w: .38, ht: .78, hb: .78, n: 2.2 },
    { z: 1.6, x: .68, y: -.05, w: .36, ht: .72, hb: .74, n: 2.2 }, { z: .5, x: .55, y: -.05, w: .36, ht: .7, hb: .7, n: 2.2 }, { z: -.6, x: .35, y: -.05, w: .25, ht: .5, hb: .5 }] }],
  extra: [{ st: [{ z: -1.8, y: .72, w: .03, ht: .02, hb: .02 }, { z: -2.9, y: .72, w: .1, ht: .38, hb: .05 }, { z: -3.4, y: .72, w: .1, ht: .48, hb: .05 }] }], // dorsal fillet
  wing: { y: .65, dih: -13.7 * D, ...pan(.6, 3.84, 2.06, 41.4, 1.1, 22.9) },
  lerx: null,
  hstab: { y: .6, anh: -16 * D, ...pan(.25, 2.2, -3.8, 38, .45, 12.7) },
  tails: [fin(0, .7, 0, 1.87, -3.0, 49, .55, 21.8)],
  ventral: false,
  pylonsAt: [[3.0, -.22, -.6], [2.2, -.05, -.1], [1.45, .15, .3]],
  gear: { mx: 3.45, mz: -1.3 },
  spine: null,
  gunX: .4, gunY: -.9, gunZ: .8, cftX: .6, cft: [.5, -1, -3], tank: { y: -1.2, z: 0 }, pod: [1.45, -.2, .3], irst: null,
};
// Per-jet marking scheme. Codes and numbers are fictional; emblems are original.
const MARKS = {
  kestrel: { modex: '44', code: 'KS', fin: 'band' },
  gale: { modex: '12', code: 'GL', fin: 'band' },
  p400: { modex: '17', code: 'BX', fin: 'band', tint: 0x7a7f52 },
  reisen: { modex: '21', code: 'HY', fin: 'band', tint: 0xd8d2bc },
  lance: { modex: '401', code: 'AW', serial: '87-401', fin: 'band' },
  thunder: { modex: '117', code: 'TD', serial: '17-117', fin: 'stripes' },
  borei: { modex: '27', code: 'BR', serial: '0327', fin: 'bolt', bigNose: true, tint: 0x2d5f9e },
  su30: { modex: '30', code: 'SU', serial: '0330', fin: 'bolt', bigNose: true, tint: 0x5a6e3a },
  su35: { modex: '35', code: 'SX', serial: '0535', fin: 'bolt', bigNose: true, tint: 0x4f7aa8 },
  j10: { modex: '101', code: 'JC', serial: '10-101', fin: 'stripes' },
  rafale: { modex: '113', code: 'RC', serial: '113-RC', fin: 'checker' },
  f35: { modex: '035', code: 'LV', serial: '19-5035', fin: 'bar', lowvis: true },
  j35: { modex: '350', code: 'JX', serial: '35-350', fin: 'bar', lowvis: true },
  wraith: { modex: '022', code: 'WX', serial: '09-4022', fin: 'bar', lowvis: true },
  f15: { modex: '015', code: 'EG', serial: '84-015', fin: 'band' },
  mig29: { modex: '29', code: 'FL', serial: '2909', fin: 'bolt', bigNose: true, tint: 0x3b7a4a },
  typhoon: { modex: '120', code: 'TY', serial: 'ZK-120', fin: 'stripes' },
  f14: { modex: '201', code: 'TC', serial: '16-201', fin: 'band' },
  m2k: { modex: '5-0', code: 'MR', serial: '2-38', fin: 'checker' },
  a10: { modex: '10', code: 'WP', serial: '80-210', fin: 'band', tint: 0x6b746a },
  su25: { modex: '25', code: 'GR', serial: '0925', fin: 'bolt', bigNose: true, tint: 0x8a7d5a },
  harrier: { modex: '07', code: 'HR', serial: 'XZ-997', fin: 'band', tint: 0x55604f },
  mirage5: { modex: '5-1', code: 'MV', serial: '5-11', fin: 'checker', tint: 0x9a7b4f },
  f18: { modex: '300', code: 'HN', serial: '16-300', fin: 'stripes' },
  gripen: { modex: '39', code: 'GR', serial: '39-208', fin: 'bolt' },
  su57: { modex: '57', code: 'FN', serial: '0157', fin: 'bolt', bigNose: true, lowvis: true },
  j20: { modex: '2021', code: 'MD', serial: '78-021', fin: 'bar', lowvis: true },
};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// Fuselage (+spine) skin height at station z
function fusAt(C, z, which) {
  const get = (st) => {
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1];
      // (free-form pts stations carry their centre as cy)
      if (z <= a.z && z >= b.z) { const f = (a.z - z) / (a.z - b.z || 1), ya = a.y ?? a.cy ?? 0, yb = b.y ?? b.cy ?? 0; return which === 'top' ? ya + a.ht + (yb + b.ht - ya - a.ht) * f : ya - a.hb + (yb - b.hb - ya + a.hb) * f; }
    }
    return null;
  };
  const f = get(C.fus) ?? 0, sp = C.spine && which === 'top' ? get(C.spine) : null;
  return sp != null ? Math.max(f, sp) : f;
}
const NAT_TINT = new THREE.Color(1, 1, 1), LOWVIS_NAT = new THREE.Color(.5, .52, .55); // stealth jets: subdued national marks
const MOUTH = new THREE.Color(0x4a0c10); // shark-mouth nose art: a dark open mouth reads on any paint
function palette(id, mats) {
  const ud = mats.decal.userData, skin = ud.skin.clone();
  const mk = { ...(MARKS[id] ?? MARKS[JET_CFG[id]?.rigId] ?? { modex: '100', code: 'AW', serial: '100', fin: 'band' }), ...(ud.mk ?? {}) }; // livery overrides (livery.js)
  mk.emblem ??= 'emblem'; mk.nat = mk.emblem.startsWith('nat_'); // national markings carry their own colours
  const team = !ud.teamGiven && mk.tint != null ? new THREE.Color(mk.tint) : ud.team.clone();
  if (mk.lowvis) { // tone-on-tone greys with a hint of team hue
    const ink = skin.clone().multiplyScalar(.6);
    return { mk, natTint: LOWVIS_NAT, ink, team: ink.clone().lerp(team, .3), red: ink.clone().multiplyScalar(.85), yel: ink.clone().multiplyScalar(1.2), white: skin.clone().multiplyScalar(1.12) };
  }
  return { mk, natTint: NAT_TINT, ink: new THREE.Color(0x23272c), team, red: new THREE.Color(0xc8321f), yel: new THREE.Color(0xe8b923), white: new THREE.Color(0xf2f2ee) };
}

// External stores by weapon id (weapons.js): [length, radius] and the geometry hung on a pylon.
// External stores: the real weapon's own model (storegeo.js) hung on a pylon at (x, y, z).
function storeGeo(R, w, id, x, y, z, hide) {
  for (const [mat, g] of storeParts(id, w)) R.add(mat, at(g, x, y, z), hide);
}

// Landing gear layout from the airframe: nose leg under the cockpit, main legs behind the wing root, and
// the ground about 0.7 m under the lowest part of the body (0.25 m under a ventral fin). C.gear overrides
// any of { nz, mz, mx, gy }. Also gives battle.js the wheel height (info.gearH) the jet sits at.
const TWIN_NOSE = new Set(['mig29', 'f14', 'f18', 'su57', 'j20', 'rafale', 'f15']);
function jetGear(C, id) {
  const W = C.wing, cz = C.canopy, o = C.gear ?? {}, bot = z => fusAt(C, z, 'bot');
  const fw = z => { for (let i = 0; i < C.fus.length - 1; i++) { const a = C.fus[i], b = C.fus[i + 1]; if (z <= a.z && z >= b.z) return a.w + (b.w - a.w) * (a.z - z) / (a.z - b.z || 1); } return .5; };
  let low = Infinity;
  for (const st of [C.fus, ...(C.inlets ?? []).map(i => i.st), ...(C.extra ?? []).map(e => e.st)]) for (const q of st) low = Math.min(low, (q.y ?? 0) - q.hb);
  for (const e of C.engines) low = Math.min(low, e.y - e.r);
  const vent = C.ventral ? C.ventral.y - C.ventral.s1 * Math.cos(C.ventral.splay || 0) : Infinity;
  const gy = o.gy ?? Math.min(low - .7, vent - .25);
  const nz = o.nz ?? cz.z0 * .55 + cz.z1 * .45, mz = o.mz ?? W.le0 - W.c0 * .6;
  const engX = Math.max(0, ...C.engines.map(e => e.x ? Math.abs(e.x) + e.r * .6 : 0));
  const mx = o.mx ?? THREE.MathUtils.clamp(Math.max(fw(mz) * .8, engX + .3, 1.0), 1, 3);
  const ny = bot(nz) + .1, my = Math.min(W.y, bot(mz) + .3), big = C.length > 18;
  const legs = [{ x: 0, y: ny, z: nz, r: big ? .36 : .3, w: .18, fold: V3(-1, 0, 0), twin: TWIN_NOSE.has(id) }];
  for (const sx of [1, -1]) legs.push({ x: sx * mx, y: my, z: mz, r: big ? .5 : .42, w: big ? .3 : .24, fold: V3(0, 0, -sx), side: sx });
  const dh = Math.min(.5, (ny - gy) * .35);
  const doors = [1, -1].map(sx => ({ x: sx * .26, y: ny + .05, z: nz - .2, h: dh, l: 1.3 }));
  return { gy, legs, doors };
}

function buildJet(ac, parts, mats) {
  const C = JET_CFG[ac.id], rid = C.rigId ?? ac.id; // custom jets borrow their body donor's rig tables (anim.js)
  const T = parts;
  const groups = {};
  const info = { gunPorts: [], pylons: [], wingtips: [], nozzles: [], props: [], length: C.length, era: 'jet' };

  // CORE
  {
    const B = new PartBuilder(mats);
    const fusG = loft(C.fus, C.fusR ?? 26), intakeG = [];
    B.add('skin', fusG);
    const cz = C.canopy;
    const n = 8, cs = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n, z = cz.z0 + (cz.z1 - cz.z0) * f;
      const bulge = Math.pow(Math.sin(Math.PI * Math.pow(f, cz.p ?? 0.7)), cz.q ?? .8);
      cs.push({ z, w: .04 + cz.w * bulge, ht: .04 + cz.h * bulge, hb: cz.hb ? .02 + cz.hb * bulge : .02, y: cz.y, n: cz.n ?? 2 }); // hb: bubble sunk into the body
    }
    if (cz.gold) mats.glass.color.set(0x6a4a10);
    B.add('glass', loft(cs, 20));
    for (const ff of cz.frames ?? [.82]) {
      const fz = cz.z0 + (cz.z1 - cz.z0) * ff, fb = Math.pow(Math.sin(Math.PI * Math.pow(ff, cz.p ?? .7)), cz.q ?? .8);
      const tr = new THREE.TorusGeometry(1, .04, 5, 18, Math.PI); tr.scale(cz.w * fb + .07, cz.h * fb + .07, 1); tr.translate(0, cz.y, fz);
      B.add('metal', tr);
    }
    // pilot + ejection seat
    const pz = (cz.z0 + cz.z1) / 2 - .2;
    B.add('dark', at(new THREE.SphereGeometry(.17, 10, 8), 0, cz.y + .32, pz));
    B.add('trim', at(new THREE.SphereGeometry(.18, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, cz.y + .36, pz));
    B.add('dark', at(box(.5, .7, .2), 0, cz.y + .15, pz - .35));
    // HUD combiner
    B.add('glass', at(box(.24, .2, .01).rotateX(-.4), 0, cz.y + .3, cz.z0 - .7));
    // spine/hump details
    if (C.spine) B.add('skin', loft(C.spine));
    // extra bodies: tail booms, stingers, nacelle fairings, dorsal humps
    for (const e of C.extra || []) {
      const g = loft(e.st, e.R || 20);
      B.add(e.mat || 'skin', e.mirror ? both(g) : g);
    }
    // intakes: a trunk loft per side whose front ring is raked, a dark face just
    // ahead of it (the trunk's own cap shows as the lip), optional DSI bump
    for (const I of C.inlets || []) {
      const sides = I.center ? [1] : [1, -1];
      const s0 = I.st[0], x0 = s0.x ?? 0, y0 = s0.y ?? 0;
      const [rkY, rkX] = I.rake || [0, 0];
      const rake = (v) => { if (v.z >= s0.z - 1e-4) v.z += rkY * (v.y - y0) + rkX * (Math.abs(v.x) - Math.abs(x0)); if (I.shear) v.x += I.shear * (v.y - y0); };
      for (const sx of sides) {
        const flip = (v) => { v.x *= sx; };
        const tg = warp(loft(I.st.map(q => ({ ...q })), I.R || 20), rake);
        const fsc = I.face ?? .84;
        const fg = warp(loft([0, 1].map(k => ({ ...s0, z: s0.z + .03 - k * .02, w: s0.w * fsc, ht: s0.ht * fsc, hb: s0.hb * fsc, ...(s0.pts ? { ps: fsc } : {}) })), I.R || 20), rake);
        if (sx < 0) { warp(tg, flip); warp(fg, flip); orient(tg); orient(fg); }
        B.add('skin', tg); B.add('dark', fg);
        intakeG.push({ geo: tg, x: sx * (x0 + s0.w * .6), sx: I.center ? 1 : sx, y: y0, z: s0.z - (I.chev ?? .7) });
        if (I.center) intakeG.push({ geo: tg, x: -(x0 + s0.w * .6), sx: -1, y: y0, z: s0.z - (I.chev ?? .7) });
        if (I.bump) { const u = I.bump; B.add('skin', at(new THREE.SphereGeometry(1, 16, 10).scale(u.rx, u.ry, u.rz), sx * u.x, u.y, u.z)); }
        if (I.splitter) { const u = I.splitter; B.add('metal', at(box(u[0], u[1], u[2]), sx * u[3], u[4], u[5])); }
      }
    }
    if (C.probe) { // fixed refuelling probe
      const [px, py, pz0, pz1] = C.probe;
      B.add('metal', at(cyl(.06, .05, pz0 - pz1, 8), px, py, (pz0 + pz1) / 2));
      B.add('chrome', at(cyl(.035, .07, .22, 8), px, py, pz0 + .1));
    }
    // MARKINGS: nose number, rescue/ejection stencils, intake danger chevrons
    {
      const S = new Stamper(B), P = palette(ac.id, mats), up = V3(0, 1, 0), mk = P.mk;
      const h = mk.bigNose ? .42 : .3, half = mk.modex.length * h * .62 / 2;
      // shark-mouth nose art sits just behind the radome seam (the radome is its own mesh), the nose number behind it
      const sh = mk.shark ? (() => { let z = C.fus[2].z - .05, hb = fusAt(C, z, 'bot'), ht = fusAt(C, z, 'top'); const hs = Math.min(1.1, (ht - hb) * .8); z -= hs * 1.0;
        hb = fusAt(C, z, 'bot'); ht = fusAt(C, z, 'top'); return { z, y: hb + (ht - hb) * .32, h: hs }; })() : null;
      const zN = Math.min(cz.z0 + .8 + (mk.bigNose ? .6 : 0), C.fus[2].z + .3 - half - .08, sh ? sh.z - sh.h - half - .15 : 99);
      for (const sx of [1, -1]) {
        const side = V3(-sx, 0, 0);
        S.text(fusG, mk.modex, V3(sx * 6, mk.bigNose ? .0 : .06, zN), side, up, h, mk.bigNose ? P.team : P.ink);
        if (!mk.lowvis) S.stamp(fusG, 'RESCUE', V3(sx * 6, cz.y - .16, cz.z1 + .6), side, up, .14, P.red);
        S.stamp(fusG, 'eject', V3(sx * 6, cz.y - .14, cz.z0 - .35), side, up, .2, mk.lowvis ? P.ink : P.red);
        if (sh) { // nose art: the dark mouth, then its teeth over it
          S.stamp(fusG, 'shark', V3(sx * 6, sh.y, sh.z), side, up, sh.h, MOUTH, { flip: sx < 0 });
          S.stamp(fusG, 'teeth', V3(sx * 6, sh.y, sh.z), side, up, sh.h, P.white, { flip: sx < 0 });
        }
      }
      if (mk.nat) { // national marking on the intake sides (or the fuselage sides behind the cockpit)
        const side = intakeG.filter(it => !C.inlets?.[0]?.center);
        if (side.length) for (const it of side) S.stamp(it.geo, mk.emblem, V3(it.x + it.sx * 6, it.y + .05, it.z - 1.6), V3(-it.sx, 0, 0), up, .8, P.natTint);
        else for (const sx of [1, -1]) { const zf = cz.z1 - .9, hb = fusAt(C, zf, 'bot'), ht = fusAt(C, zf, 'top');
          S.stamp(fusG, mk.emblem, V3(sx * 6, hb + (ht - hb) * .5, zf), V3(-sx, 0, 0), up, Math.min(.9, (ht - hb) * .55), P.natTint); }
      }
      for (const it of intakeG) S.stamp(it.geo, 'chevron', V3(it.x + it.sx * 6, it.y, it.z), V3(-it.sx, 0, 0), V3(0, 0, -1), .3, P.red);
    }
    // moving parts owned by the core: speedbrake panels and weapon-bay doors (see anim.js)
    const R = new RigBuilder(mats);
    info.anim = { ...rigConsts(C.vecId ?? rid), open: 0, pivot: null, delta: !C.hstab };
    info.anim.brake = rigBrakes(R, rid, C, z => fusAt(C, z, 'top'), z => fusAt(C, z, 'bot'));
    const bd = rigBayDoors(R, C, z => fusAt(C, z, 'bot'));
    info.anim.bay = bd.main; info.anim.side = bd.side;
    const gs = jetGear(C, rid); rigGear(R, gs); info.anim.gear = true; info.gearH = -gs.gy;
    groups.core = B.build('core');
    { const rg = R.build(); if (rg) groups.core.add(rg); }
    info.cockpit = new THREE.Vector3(0, cz.y + .35, pz);
  }

  // ENGINE core (turbine face, hot section) and NOZZLE
  {
    const B = new PartBuilder(mats), N = new PartBuilder(mats), R = new RigBuilder(mats);
    const t = T.engine, tn = T.nozzle, vecOn = info.anim.vec > 0;
    for (const e of C.engines) {
      if (e.box) {
        const len = e.len ?? 1.3; // real nozzle length: upgrades change the finish, not the size
        N.add('metal', at(box(e.r * 2.4, e.r * 1.4, len), e.x, e.y, e.z - len / 2 + .1));
        B.add('hot', at(box(e.r * 2.0, e.r * 1.0, .02), e.x, e.y, e.z - len + .3));
        if (t >= 1) B.add('accent', at(box(e.r * 2.45, .05, .2), e.x, e.y + e.r * .72, e.z + .2));
        if (t >= 2) B.add('team', at(box(e.r * 1.9, .03, .03), e.x, e.y, e.z - len + .28));
        for (const sy of [1, -1]) {
          let p;
          if (e.saw) { // flap with a serrated (sawtooth) trailing edge
            const L = .9 + tn * .2, W = e.r * 2.5, nt = e.saw, dep = W / nt * .55, sh = new THREE.Shape();
            sh.moveTo(-W / 2, 0); sh.lineTo(W / 2, 0);
            for (let k = 0; k <= 2 * nt; k++) sh.lineTo(W / 2 - W * k / (2 * nt), -(k % 2 ? L - dep : L));
            p = new THREE.ExtrudeGeometry(sh, { depth: .06, bevelEnabled: false }); p.rotateX(Math.PI / 2); p.translate(0, .03, 0);
          } else { p = box(e.r * 2.5, .06, .9 + tn * .2); p.translate(0, 0, -.45); }
          const h = V3(e.x, e.y + sy * e.r * .72, e.z - len + .25);
          p.rotateX(sy * (tn >= 2 ? .14 : tn >= 1 ? .07 : .02)); p.translate(h.x, h.y, h.z);
          // flaps open apart in afterburner (OPEN) and swing together in pitch (VEC, thrust vectoring)
          R.add(tn >= 1 ? 'chrome' : 'metal', p, [RIG.OPEN, h, V3(sy, 0, 0)], vecOn ? [RIG.VEC, h, V3(1, 0, 0)] : null);
        }
        info.anim.open = 10 * D; info.anim.pivot = V3(0, e.y, e.z - len + .25);
        info.nozzles.push({ pos: new THREE.Vector3(e.x, e.y, e.z - len - .45), r: e.r * .9, flat: true, face: new THREE.Vector3(e.x, e.y, e.z - len + .28), fr: e.r });
      } else {
        const len = e.len ?? 1.15; // real nozzle length: upgrades change the finish, not the size
        // shroud ends at the petal hinge; the iris petals are rigged (anim.js rigPetals)
        N.add('metal', lathe([[e.r * 1.0, 0.15], [e.r * .98, -.1], [e.r * .94, -len * .45]], 24).translate(e.x, e.y, e.z));
        info.anim.open = rigPetals(R, e, len, tn, vecOn); info.anim.pivot = V3(0, e.y, e.z - len * .45);
        if (vecOn) for (let i = 0; i < 3; i++) { // vectoring actuators (only jets that really vector)
          const a = i / 3 * Math.PI * 2 + .5;
          N.add('chrome', at(cyl(.05, .05, len * .8, 6), e.x + Math.cos(a) * e.r * 1.05, e.y + Math.sin(a) * e.r * 1.05, e.z - len * .3));
        }
        B.add('hot', at(new THREE.CircleGeometry(e.r * .78, 20).rotateY(Math.PI), e.x, e.y, e.z - .6));
        // afterburner flameholder in front of the turbine face: two gutter rings on radial spokes, centre cone
        for (const k of [.32, .6]) B.add('dark', at(new THREE.TorusGeometry(e.r * k, e.r * .035, 4, 20), e.x, e.y, e.z - .7));
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; B.add('dark', at(box(e.r * .05, e.r * .05, .08).translate(0, e.r * .46, 0).rotateZ(a), e.x, e.y, e.z - .7)); }
        B.add('dark', lathe([[e.r * .2, -.62], [e.r * .1, -.82], [.01, -.9]], 10).translate(e.x, e.y, e.z));
        B.add('dark', lathe([[e.r * .8, -.62], [e.r * .78, -len * .8]], 20).translate(e.x, e.y, e.z));
        if (t >= 1) B.add('accent', lathe([[e.r * 1.03, -.15], [e.r * 1.03, -.35]], 24).translate(e.x, e.y, e.z));
        if (t >= 2) B.add('team', at(new THREE.TorusGeometry(e.r * .6, .025, 6, 24).rotateY(Math.PI), e.x, e.y, e.z - .58));
        info.nozzles.push({ pos: new THREE.Vector3(e.x, e.y, e.z - len), r: e.r * .8, face: new THREE.Vector3(e.x, e.y, e.z - .62), fr: e.r * .78 });
      }
    }
    groups.engine = B.build('engine');
    groups.nozzle = N.build('nozzle');
    { const rg = R.build(); if (rg) groups.nozzle.add(rg); }
  }

  // WINGS
  {
    const B = new PartBuilder(mats);
    const W = C.wing, t = T.wings;
    const dh = W.dih || 0, wy = s => W.y + (s - W.s0 + .4) * Math.tan(dh); // dihedral (+) / anhedral (-)
    const wg = taper({ s0: W.s0 - .4, s1: W.s1, le0: W.le0 + .4 * (W.le0 - W.le1) / (W.s1 - W.s0), le1: W.le1, c0: W.c0 + .4 * (W.c0 - W.c1) / (W.s1 - W.s0), c1: W.c1, t0: W.t0 ?? .055, t1: .04, y: W.y, dihedral: dh, n: 4 });
    const wgs = both(wg);
    const R = new RigBuilder(mats); // flaperons (elevons on the delta) hinge on their leading edge
    const SW = C.sweep ? rigSweep(W, C.sweep.pivot) : null;
    if (C.sweep) info.sweepPivot = C.sweep.pivot; // wingtip effects follow the swinging panels (battle.js tipAt) // variable sweep: the outer panels are rigged
    if (SW) { R.add('skin', wgs[0], SW[0]); R.add('skin', wgs[1], SW[1]); info.anim.sweep = C.sweep.max * D; }
    else B.add('skin', wgs);
    if (C.lerx) {
      const L = C.lerx;
      B.add('skin', both(taper({ s0: L.s0, s1: L.s1, le0: L.le0, le1: L.le1, c0: L.c0, c1: L.c1, t0: .04, t1: .035, y: W.y + .05, n: 2 })));
    }
    // flaperons / leading edge flaps in metal tone
    const fr = (s) => W.le0 + (W.le1 - W.le0) * ((s - W.s0) / (W.s1 - W.s0));
    const ch = (s) => W.c0 + (W.c1 - W.c0) * ((s - W.s0) / (W.s1 - W.s0));
    rigFlaperons(R, { s0: W.s0 + .2, s1: W.s1 * .7, le0: fr(W.s0 + .2) - ch(W.s0 + .2) * .8, le1: fr(W.s1 * .7) - ch(W.s1 * .7) * .78, c0: ch(W.s0 + .2) * .2, c1: ch(W.s1 * .7) * .22, t0: .07, t1: .06, y: wy(W.s0 + .2), dihedral: dh, n: 1 }, SW);
    const tipY = wy(W.s1), tipZ = W.le1 - W.c1 * .5;
    if (SW) { // tip lights ride on the swinging panels
      R.add('navR', at(new THREE.SphereGeometry(0.07, 6, 4), W.s1 + .03, tipY, tipZ + .3), SW[0]);
      R.add('navG', at(new THREE.SphereGeometry(0.07, 6, 4), -W.s1 - .03, tipY, tipZ + .3), SW[1]);
    } else navLights(B, W.s1 + .03, tipY, tipZ + .3);
    info.wingtips.push(new THREE.Vector3(W.s1, tipY, tipZ), new THREE.Vector3(-W.s1, tipY, tipZ));
    if (t >= 1 && !SW) {
      B.add('accent', both(taper({ s0: W.s0 + .3, s1: W.s1 * .92, le0: fr(W.s0 + .3) + .01, le1: fr(W.s1 * .92) + .01, c0: ch(W.s0 + .3) * .16, c1: ch(W.s1 * .92) * .18, t0: .28, t1: .2, y: wy(W.s0 + .3), dihedral: dh, n: 1 })));
      B.add('trim', both(taper({ s0: W.s1 - .5, s1: W.s1 + .01, le0: fr(W.s1 - .5) + .005, le1: W.le1 + .005, c0: ch(W.s1 - .5) + .01, c1: W.c1 + .01, t0: .06, t1: .05, y: wy(W.s1 - .5), dihedral: dh, n: 1 })));
    }
    if (t >= 2 && !SW) {
      for (const sx of [1, -1]) for (const f of [.45, .7]) {
        const s = W.s0 + (W.s1 - W.s0) * f;
        B.add('team', at(box(.015, .08, ch(s) * .5), sx * s, wy(s) + .08, fr(s) - ch(s) * .3));
      }
      if (C.lerx) B.add('team', both(taper({ s0: C.lerx.s0 + .1, s1: C.lerx.s1 - .1, le0: C.lerx.le0 - .5, le1: C.lerx.le1 - .3, c0: .06, c1: .06, t0: .5, t1: .5, y: W.y + .1, n: 1 })));
    }
    // wing markings: team emblem on the upper surfaces, NO STEP on the flaps (not on swinging wings)
    if (!SW) {
      const S = new Stamper(B), P = palette(ac.id, mats), down = V3(0, -1, 0), fwd = V3(0, 0, 1);
      const [wl, wr] = wgs;
      for (const [g, sx] of [[wl, 1], [wr, -1]]) {
        const s = W.s0 + (W.s1 - W.s0) * .5, h = Math.min(ch(s) * .5, 1.5);
        if (P.mk.emblem !== 'none') S.stamp(g, P.mk.lowvis && P.mk.emblem === 'emblem' ? 'emblemLo' : P.mk.emblem, V3(sx * s, W.y + 5, fr(s) - ch(s) * .42), down, fwd, h, P.mk.nat ? P.natTint : P.team);
        const s2 = W.s0 + .7;
        S.stamp(g, 'NOSTEP', V3(sx * s2, W.y + 5, fr(s2) - ch(s2) * .62), down, fwd, .11, P.mk.lowvis ? P.ink : P.ink);
      }
    }
    groups.wings = B.build('wings');
    { const rg = R.build(); if (rg) groups.wings.add(rg); }
  }

  // ARMAMENT: missiles on pylons + gun
  {
    const B = new PartBuilder(mats), R = new RigBuilder(mats);
    const t = T.missiles;
    const count = T.load ? 2 * T.load.length : 2 + 2 * t;
    const slots = [];
    for (const p of C.bayAt ?? C.pylonsAt) for (const sx of [1, -1]) slots.push([sx * p[0], p[1], p[2], p[3], p, sx]);
    const load = T.load; // weapon id per station pair (weapons.js); default: IR outer pair, radar missiles inboard
    for (let i = 0; i < count && i < slots.length; i++) {
      const [x, y, z, kind, q, sx] = slots[i];
      const w = load?.[i >> 1] ?? (i >= 2 ? 'radar' : 'ir');
      const big = w !== 'ir', sid = T.pick?.[w];
      const [len, r] = storeDims(sid, w);
      if (C.bayAt) { // internal bay: stored out of sight, shown only while it is launched (anim.js)
        const b = rigBayMissile(R, i, q, sx, len, r, zz => fusAt(C, zz, 'bot'));
        info.pylons.push(b.pos); (info.bays ??= [])[i] = b.t; (info.anim.slots ??= [])[i] = { t: b.t, a: b.a, sx };
        continue;
      }
      if (kind === 'tip') {
        B.add('metal', at(box(.08, .1, 2.2), x, y, z));
      } else {
        B.add('metal', at(box(.08, .25, 1.3), x, y + .12, z));
      }
      const yy = kind === 'tip' ? y : y - .12 - (big && w !== 'radar' ? r - .1 : 0);
      const mx = x + (kind === 'tip' ? Math.sign(x) * .1 : 0), hide = i < 8 && w !== 'rkt' ? [RIG.MSL + i, V3(mx, yy, z), null] : null;
      storeGeo(R, w, sid, mx, yy, z, hide);
      info.pylons.push(new THREE.Vector3(x, yy, z));
    }
    groups.missiles = B.build('missiles');
    { const rg = R.build(); if (rg) groups.missiles.add(rg);
      // internal bays start closed with their stores stowed out of sight (the hangar, distant LOD models and
      // remote jets never see a launch sequence, so the hidden state must be the rest pose)
      if (rg && C.bayAt) rg.traverse(o => { const u = o.material?.userData?.rigU?.value; if (u) for (let i = 0; i < 8; i++) u[(RIG.MSL + i) >> 2].setComponent((RIG.MSL + i) & 3, 1); }); }
  }

  // GUN
  {
    const B = new PartBuilder(mats);
    const t = T.gun;
    const gx = C.gunX ?? .65, gz = C.gunZ ?? C.canopy.z1, gy = C.gunY ?? .35;
    B.add('dark', at(cyl(.08 + t * .02, .08 + t * .02, .05, 10), gx, gy, gz - .2));
    if (t < 2) for (let i = 0; i < 3 + t * 2; i++) { const a = i / (3 + t * 2) * Math.PI * 2; B.add('metal', at(cyl(.018, .018, .6, 5), gx + Math.cos(a) * .045, gy + Math.sin(a) * .045, gz - .05)); }
    else { B.add('chrome', at(cyl(.045, .04, .9, 8), gx, gy, gz + .05)); B.add('metal', at(cyl(.06, .06, .12, 8), gx, gy, gz + .45)); }
    B.add('metal', at(box(.25, .02, .6), gx, gy + .1, gz - .4));
    info.gunPorts.push(new THREE.Vector3(gx, gy, gz + .4));
    groups.gun = B.build('gun');
  }

  // AIRFRAME: tails, stabilators, ventral fins, CFTs
  {
    const B = new PartBuilder(mats);
    const t = T.airframe, H = C.hstab;
    for (const tl of C.tails) if (t >= 1) { // leading-edge reinforcement strips
      const le = taper({ s0: .2, s1: tl.s1 - .5, le0: tl.le0 - .2 * (tl.le0 - tl.le1) / tl.s1 + .01, le1: tl.le1 + (tl.le0 - tl.le1) * .5 / tl.s1 + .01, c0: .22, c1: .16, t0: .32, t1: .3, n: 1 });
      le.rotateZ(Math.PI / 2 + tl.cant); le.translate(tl.x, tl.y, 0); B.add('chrome', le);
    }
    if (t >= 2) for (let k = 0; k < 4; k++) B.add('metal', at(box(.7, .03, .8), 0, C.fus[6].ht + (C.fus[6].y ?? 0) + .02, -1.5 - k * 1.0));
    const R = new RigBuilder(mats);
    if (H) rigStabs(R, H); // all-moving stabilators
    for (const tl of C.tails) {
      const f = taper({ s0: 0, s1: tl.s1, le0: tl.le0, le1: tl.le1, c0: tl.c0, c1: tl.c1, t0: .06, t1: .045, n: 3 });
      f.rotateZ(Math.PI / 2 + tl.cant); f.translate(tl.x, tl.y, 0);
      B.add('skin', f);
      rigRudder(R, tl);
      const tip = taper({ s0: tl.s1 - .45, s1: tl.s1 + .01, le0: tl.le1 + (tl.le0 - tl.le1) * .15 + .01, le1: tl.le1 + .01, c0: tl.c1 * 1.3 + .02, c1: tl.c1 + .02, t0: .07, t1: .06, n: 1 });
      tip.rotateZ(Math.PI / 2 + tl.cant); tip.translate(tl.x, tl.y, 0);
      B.add('trim', tip);
      // fin markings: squadron flash near the tip, tail code, serial
      {
        const S = new Stamper(B), P = palette(ac.id, mats), mk = P.mk;
        const ang = Math.PI / 2 + tl.cant, Z = V3(0, 0, 1);
        const span = V3(1, 0, 0).applyAxisAngle(Z, ang), nrm = V3(0, 1, 0).applyAxisAngle(Z, ang);
        const pt = (fs, fc) => { const sp = tl.s1 * fs, le = tl.le0 + (tl.le1 - tl.le0) * fs, ch = tl.c0 + (tl.c1 - tl.c0) * fs; return { p: V3(tl.x, tl.y, le - ch * fc).addScaledVector(span, sp), ch }; };
        for (const sd of [1, -1]) {
          const dir = nrm.clone().multiplyScalar(-sd), off = nrm.clone().multiplyScalar(sd * 4);
          const a = pt(.74, .52);
          if (mk.fin === 'none') { /* no fin flash */ } else if (mk.fin === 'flag') S.stamp(f, 'flag_' + (mk.nation ?? 'us'), a.p.clone().add(off), dir, span, Math.min(a.ch * .3, .62), P.natTint); else if (mk.fin === 'band' || mk.fin === 'bar') S.stamp(f, mk.fin, a.p.clone().add(off), dir, span, mk.fin === 'bar' ? .14 : .3, P.team, { w: a.ch * .95 });
          else S.stamp(f, mk.fin, a.p.clone().add(off), dir, span, Math.min(a.ch * .5, .75), P.team);
          const b = pt(.42, .5), hc = Math.min(b.ch * .2, .5);
          S.text(f, mk.code, b.p.clone().add(off), dir, span, hc, P.ink, { spacing: .7 });
          const c = pt(.2, .5);
          S.text(f, mk.serial, c.p.clone().add(off), dir, span, .13, P.ink, { spacing: .6 });
        }
      }
      B.add('navW', at(new THREE.SphereGeometry(.06, 6, 4), tl.x - Math.sin(tl.cant) * tl.s1, tl.y + Math.cos(tl.cant) * tl.s1, tl.le1 - tl.c1));
      if (tl.pod) { // fin-tip fairing (ECM / RWR)
        const [pl, pr, pz] = tl.pod, py = tl.y + tl.s1 - .02;
        B.add('skin', at(lathe([[.01, pl * .5], [pr * .8, pl * .3], [pr, 0], [pr, -pl * .4], [pr * .6, -pl * .5]], 12), tl.x, py, pz));
        B.add('dark', at(new THREE.CircleGeometry(pr * .55, 10).rotateY(Math.PI), tl.x, py, pz - pl * .5 - .01));
      }
    }
    if (C.canard) {
      const K = C.canard;
      rigCanards(R, K, t >= 1); // all-moving foreplanes
    }
    if (C.ventral) {
      const V = C.ventral;
      for (const sx of [1, -1]) {
        const v = taper({ s0: 0, s1: V.s1 ?? .9, le0: V.le0 ?? -4.4, le1: V.le1 ?? -5.4, c0: V.c0 ?? 1.6, c1: V.c1 ?? .9, t0: .05, t1: .05, n: 1 });
        v.rotateZ(-Math.PI / 2 - sx * (V.splay ?? .35)); v.translate(sx * V.x, V.y, 0);
        B.add('skin', v);
      }
    }
    groups.airframe = B.build('airframe');
    { const rg = R.build(); if (rg) groups.airframe.add(rg); }
  }

  // FUEL
  {
    const B = new PartBuilder(mats);
    const t = T.fuel;
    if (t >= 1) { // conformal tanks
      for (const sx of [1, -1]) {
        const x = C.cftX, [cy, cz0, cz1] = C.cft ?? [.55, 1.2, -4.6];
        B.add('skin', loft([{ z: cz0, w: .05, ht: .05, hb: .02, y: cy + .05, x: sx * x, n: 2 }, { z: cz0 - .8, w: .28, ht: .2, hb: .02, y: cy, x: sx * x }, { z: cz1 + 1.2, w: .3, ht: .2, hb: .02, y: cy - .05, x: sx * x }, { z: cz1, w: .06, ht: .05, hb: .02, y: cy - .1, x: sx * x }]));
      }
    }
    if (t >= 2) { // centerline tank
      const TK = C.tank;
      B.add('skin', at(lathe([[.01, 1.8], [.25, 1.4], [.42, .6], [.45, -.6], [.35, -1.5], [.05, -2.0]], 16), 0, TK.y, TK.z));
      B.add('metal', at(box(.08, .35, 1.2), 0, TK.y + .4, TK.z));
      B.add('trim', at(cyl(.452, .452, .15, 16), 0, TK.y, TK.z + .4));
    }
    groups.fuel = B.build('fuel');
  }

  // AVIONICS
  {
    const B = new PartBuilder(mats);
    const t = T.sensors, cz = C.canopy, nose = C.fus[0].z;
    pitot(B, 0, 0, nose - .05, .9);
    antenna(B, 0, fusAt(C, cz.z1 - 1.5, 'top') - .03, cz.z1 - 1.5, .35);
    antenna(B, 0, fusAt(C, cz.z0 - 1, 'bot') + .03, cz.z0 - 1, -.3);
    if (t >= 1) { // IRST ball
      const [ix, iy, iz] = C.irst ?? [.25, cz.y + .2, cz.z0 + .45];
      B.add('glass', at(new THREE.SphereGeometry(.14, 14, 10), ix, iy, iz));
      B.add('metal', at(new THREE.SphereGeometry(.15, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), ix, iy, iz));
    }
    if (t >= 2) { // targeting pod
      const [px, py, pz] = C.pod;
      B.add('metal', at(cyl(.17, .17, 2.0, 14), px, py, pz));
      B.add('glass', at(new THREE.SphereGeometry(.17, 12, 10), px, py, pz + 1.0));
      B.add('dark', at(box(.06, .22, .4), px, py + .2, pz));
      B.add('navW', at(new THREE.SphereGeometry(.04, 6, 4), 0, cz.y + .65, cz.z1 - 2.2));
    }
    groups.sensors = B.build('sensors');
  }

  // RADAR: radome style tells the set apart (mechanical / passive ESA / AESA)
  {
    const B = new PartBuilder(mats);
    const t = T.radar;
    const st = C.fus.slice(0, 3);
    // a real radome is a skin-toned composite cone with a thin seam; the radar tier only shows as that seam
    B.add('radome', loft(st.map((q, i) => ({ ...q, w: q.w + .004, ht: q.ht + .004, hb: q.hb + .004, z: i === 2 ? q.z + .3 : q.z })), 32));
    if (t >= 1) B.add('dark', loft([st[2], st[2]].map((q, i) => ({ ...q, z: q.z + .3 - i * .025, w: q.w + .008, ht: q.ht + .008, hb: q.hb + .008 })), 32));
    groups.radar = B.build('radar');
  }

  // COUNTERMEASURES: flare/chaff dispensers and ECM pod
  {
    const B = new PartBuilder(mats);
    const t = T.cm, st = C.fus[7], by = fusAt(C, st.z, 'bot');
    const boxes = 2 + t * 2;
    for (let i = 0; i < boxes; i++) {
      const sx = i % 2 ? -1 : 1, k = Math.floor(i / 2);
      B.add('metal', at(box(.28, .08, .45), sx * (st.w * .55), by - .02, st.z + 1.2 - k * .6));
      for (let j = 0; j < 3; j++) B.add(k >= 1 ? 'trim' : 'dark', at(box(.05, .02, .05), sx * (st.w * .55) - .08 + j * .08, by - .065, st.z + 1.2 - k * .6));
      (info.dispensers ??= []).push(V3(sx * (st.w * .55), by - .08, st.z + 1.2 - k * .6));
    }
    if (t >= 2) { // ECM jammer pod
      const pz = st.z + 2.6, py = by - .45;
      B.add('skin', at(cyl(.16, .16, 2.2, 12), 0, py, pz));
      B.add('dark', at(lathe([[.16, 0], [.1, .3], [.01, .4]], 12), 0, py, pz + 1.1));
      B.add('dark', at(lathe([[.01, -.4], [.1, -.3], [.16, 0]], 12), 0, py, pz - 1.1));
      B.add('metal', at(box(.06, .3, 1.0), 0, py + .25, pz));
      B.add('team', at(box(.34, .02, .5), 0, py + .02, pz));
    }
    groups.cm = B.build('cm');
  }
  return { groups, info };
}

// Public: build a full aircraft model.
export function buildAircraft(id, parts = {}, teamColor = null, livery = null) {
  const ac = byId(id);
  const p = { ...defaultParts(ac), ...parts };
  const mats = liveryMaterials(ac, livery, teamColor);
  const { groups, info } = ac.era === 'jet' ? buildJet(ac, p, mats) : buildProp(ac, p, mats);
  const root = new THREE.Group();
  for (const k in groups) root.add(groups[k]);
  root.userData = { id, groups, info, mats };
  return root;
}

// ---------- custom jets (custom.js) ----------
// One airframe mixed from donor jets, part by part: fuselage (centre and aft body, booms, gear, bays, gun),
// nose (radome and forebody ahead of the windscreen), cockpit (canopy), intakes, engines, wings, tail and
// canards. Every borrowed piece is re-seated on the mixed fuselage's own surface: the nose is scaled to
// the fuselage cross-section at the windscreen, the canopy sits on the spine, intakes keep their place
// relative to the body's width and height, wing / canard / stab roots start inside the skin, fins stand
// on the top (or the body's own fin line), and everything is kept within the fuselage's length.
const lerp = (a, b, t) => a + (b - a) * t;
function fusW(C, z) { const f = C.fus; if (z >= f[0].z) return f[0].w; for (let i = 0; i < f.length - 1; i++) { const a = f[i], b = f[i + 1]; if (z <= a.z && z >= b.z) return lerp(a.w, b.w, (a.z - z) / (a.z - b.z || 1)); } return f[f.length - 1].w; }
const fusMid = (C, z) => (fusAt(C, z, 'top') + fusAt(C, z, 'bot')) / 2;
// scale one fuselage station about its own centre (also free-form pts stations) and move it
function scaleSt(q, sx, sy, dz, dy) {
  const cy = q.cy ?? q.y ?? 0, o = { ...q, z: q.z + dz, w: q.w * sx, ht: q.ht * sy, hb: q.hb * sy };
  if (q.y != null) o.y = q.y + dy;
  if (q.cy != null) o.cy = q.cy + dy;
  if (q.pts) o.pts = q.pts.map(([x, y]) => [x * sx, (y - cy) * sy + cy + dy]);
  return o;
}
export function customJetCfg(def) {
  const J = id => JET_CFG[id];
  const F = J(def.fuselage ?? def.body), N = J(def.nose) ?? F, K = J(def.cockpit) ?? F, I = J(def.intakes) ?? F, E = J(def.engines) ?? F;
  const Wd = J(def.wings) ?? F, Td = J(def.tail) ?? F, Kd = def.canard === 'none' ? null : def.canard ? J(def.canard) : F;
  const ws = def.wingScale ?? 1, wz = def.wingShift ?? 0, ts = def.tailScale ?? 1;
  // FUSELAGE with the donor nose: stations ahead of the fuselage's windscreen come from the nose donor,
  // scaled so its last station matches the fuselage cross-section there
  const zj = F.canopy.z0, nj = N.canopy.z0;
  const aft = F.fus.filter(q => q.z <= zj);
  let fus = F.fus;
  if (N !== F) {
    const fw = fusW(F, zj), nw = fusW(N, nj), fh = fusAt(F, zj, 'top') - fusAt(F, zj, 'bot'), nh = fusAt(N, nj, 'top') - fusAt(N, nj, 'bot');
    const sx = fw / Math.max(.05, nw), sy = fh / Math.max(.05, nh), dz = zj - nj, mF = fusMid(F, zj), mN = fusMid(N, nj);
    // scaled about the joint: each station's centre keeps its height above the nose donor's joint centre (times sy)
    const nose = N.fus.filter(q => q.z > nj + .05).map(q => { const c = q.cy ?? q.y ?? 0; return scaleSt(q, sx, sy, dz, mF + (c - mN) * sy - c); });
    fus = [...nose, ...aft];
  }
  const B = { ...F, fus };
  const len = Math.max(F.length, fus[0].z - fus[fus.length - 1].z), zEnd = fus[fus.length - 1].z, zTail = Math.min(...F.engines.map(e => e.z));
  const top = z => fusAt(B, z, 'top'), bot = z => fusAt(B, z, 'bot'), W = z => fusW(B, z);
  const keepIn = (zf, za) => Math.max(0, (zTail + .3) - za) - Math.max(0, zf - (B.fus[0].z - 1)); // shift that keeps [za..zf] on the body
  // COCKPIT: donor canopy, its front frame on the windscreen, sitting on the spine the same way it did
  const cz = K.canopy, kmid = (cz.z0 + cz.z1) / 2, dzc = zj - cz.z0, mid = kmid + dzc;
  const canopy = K === F ? F.canopy : { ...cz, z0: zj, z1: cz.z1 + dzc, y: top(mid) + (cz.y - fusAt(K, kmid, 'top')), w: Math.min(cz.w, W(mid) * .92) };
  // INTAKES: donor trunks, lip on the fuselage's lip line (or just aft of the canopy), placed by their
  // fraction of the body's half-width and height
  let inlets = F.inlets;
  if (I !== F) {
    const lip = F.inlets?.[0]?.st[0].z ?? canopy.z1 + .4, dzi = lip - I.inlets[0].st[0].z;
    const mapP = (x, y, zD) => { const z = zD + dzi, rw = W(z) / Math.max(.1, fusW(I, zD)), t = (y - fusAt(I, zD, 'bot')) / Math.max(.1, fusAt(I, zD, 'top') - fusAt(I, zD, 'bot'));
      return [x * rw, lerp(bot(z), top(z), t), z, rw]; };
    inlets = I.inlets.map(L => ({ ...L, st: L.st.map(q => { const [x, y, z, rw] = mapP(q.x ?? 0, q.y ?? 0, q.z); return { ...q, x, y, z, w: q.w * Math.min(1.3, Math.max(.75, rw)) }; }),
      ...(L.bump ? { bump: (() => { const [x, y, z] = mapP(L.bump.x, L.bump.y, L.bump.z); return { ...L.bump, x, y, z }; })() } : {}),
      ...(L.splitter ? { splitter: (() => { const u = L.splitter, [x, y, z] = mapP(u[3], u[4], u[5]); return [u[0], u[1], u[2], x, y, z]; })() } : {}) }));
  }
  // ENGINES: donor count and size at the fuselage's own nozzle station; twin engines spread to the body
  const twinF = F.engines.length > 1, ez = F.engines[0].z, ey = F.engines[0].y;
  const engines = E === F ? F.engines : E.engines.map(e => ({ ...e, z: ez, y: ey,
    x: e.x === 0 ? 0 : Math.sign(e.x) * (twinF ? Math.abs(F.engines[0].x) : Math.max(e.r * 1.02, W(ez) * .55)) }));
  if (E !== F) { // make sure the tail section wraps the nozzles
    const need = Math.max(...engines.map(e => Math.abs(e.x) + e.r)), rad = Math.max(...engines.map(e => e.r));
    for (let i = 0; i < fus.length; i++) if (fus[i].z <= ez + 1.6 && fus[i].z >= ez - .05 && !fus[i].pts) fus[i] = { ...fus[i], w: Math.max(fus[i].w, need), ht: Math.max(fus[i].ht, rad), hb: Math.max(fus[i].hb, rad) };
  }
  // WINGS: donor planform scaled by ws, root chord centred where the fuselage's root chord was, root inside
  // the skin; a swing wing keeps its glove (from the body side out to the pivot) and its pivot
  const dw = Wd.wing, bw = F.wing;
  let le0 = bw.le0 - bw.c0 / 2 + wz + dw.c0 * ws / 2;
  le0 += keepIn(le0, le0 - dw.c0 * ws);
  const zr = le0 - dw.c0 * ws / 2, wr = W(zr);
  const gap = Wd.sweep ? (dw.s0 - fusW(Wd, dw.le0 - dw.c0 / 2)) * ws : 0;
  const s0 = Wd.sweep ? wr + gap : Math.min(bw.s0, wr * .9);
  const wy = Math.min(top(zr) - .12, Math.max(bot(zr) + .12, Wd === F ? bw.y : bw.y));
  const wing = { ...dw, y: wy, s0, s1: s0 + (dw.s1 - dw.s0) * ws, le0, le1: le0 - (dw.le0 - dw.le1) * ws, c0: dw.c0 * ws, c1: dw.c1 * ws };
  const sweep = Wd.sweep ? { ...Wd.sweep, pivot: [s0, le0 + (Wd.sweep.pivot[1] - dw.le0) * ws] } : null;
  const lerx = Wd.sweep && Wd.lerx ? { ...Wd.lerx, s0: wr * .85, s1: s0 + .4, le0: le0 + (Wd.lerx.le0 - dw.le0) * ws, le1: le0 + (Wd.lerx.le1 - dw.le0) * ws, c0: Wd.lerx.c0 * ws, c1: Wd.lerx.c1 * ws }
    : Wd === F ? F.lerx : null;
  // pylons spread along the wing (a tip rail if the wing donor had one), following any dihedral
  const tip = Wd.pylonsAt.some(p => p[3] === 'tip'), nP = 3;
  const yAt = sp => wing.y + (sp - wing.s0) * Math.tan(wing.dih || 0);
  const at = f => { const sp = lerp(wing.s0, wing.s1, f), le = lerp(wing.le0, wing.le1, f), ch = lerp(wing.c0, wing.c1, f); return [sp, yAt(sp) - .2, le - ch * .45]; };
  const wingPylons = [...(tip && !sweep ? [[wing.s1, yAt(wing.s1), wing.le1 - wing.c1 * .5, 'tip']] : []), ...Array.from({ length: nP }, (_, i) => at((sweep ? .35 : .72) - i * ((sweep ? .3 : .47) / (nP - 1))))];
  // TAIL: stabs centred where the fuselage's stabs were (fins where its fins were on a tailless body)
  const midH = H => H.le0 - H.c0 / 2;
  let dz = F.hstab && Td.hstab ? midH(F.hstab) - midH(Td.hstab) : F.tails[0].le0 - Td.tails[0].le0;
  { const zs = [...Td.tails.flatMap(t => [t.le0, t.le0 - t.c0 * ts]), ...(Td.hstab ? [Td.hstab.le0, Td.hstab.le0 - Td.hstab.c0 * ts] : [])].map(z => z + dz);
    const over = Math.min(...zs) - (zEnd - .6); if (over < 0) dz -= over; } // never past the end of the body
  const zb = Td.tails[0].le0 + dz - Td.tails[0].c0 * ts * .4;
  const twinB = F.tails.length > 1, twinD = Td.tails.length > 1;
  const tails = Td.tails.map(t => {
    const zc = t.le0 + dz - t.c0 * ts * .4;
    const x = !twinD ? 0 : twinB ? Math.sign(t.x) * Math.abs(F.tails[0].x) : Math.sign(t.x) * Math.max(.4, W(zc) * .75);
    const y = twinD && twinB ? F.tails[0].y : !twinD ? top(zc) - .06 : lerp(fusMid(B, zc), top(zc), .55);
    return { ...t, x, y, s1: t.s1 * ts, le0: t.le0 + dz, le1: t.le0 + dz - (t.le0 - t.le1) * ts, c0: t.c0 * ts, c1: t.c1 * ts };
  });
  const hstab = Td.hstab ? (() => { const H = Td.hstab, z = midH(H) + dz, w0 = F.hstab && Td !== F ? F.hstab.s0 : Td === F ? H.s0 : W(z) * .9;
    const y = F.hstab ? F.hstab.y : Math.min(top(z) - .08, Math.max(bot(z) + .08, H.y));
    return { ...H, y, s0: w0, s1: w0 + (H.s1 - H.s0) * ts, le0: H.le0 + dz, le1: H.le0 + dz - (H.le0 - H.le1) * ts, c0: H.c0 * ts, c1: H.c1 * ts }; })() : null;
  const ventral = Td.ventral ? { ...Td.ventral, x: Math.min(W(zb) * .7, Td.ventral.x * W(zb) / Math.max(.2, fusW(Td, Td.tails[0].le0))), y: bot(zb) + .06, le0: (Td.ventral.le0 ?? -4.4) + dz, le1: (Td.ventral.le1 ?? -5.4) + dz } : false;
  // CANARDS: just behind the cockpit (or where the fuselage carries its own), root inside the skin
  let canard = null;
  if (Kd?.canard) { const C0 = Kd.canard, za = F.canard && Kd === F ? C0.le0 : Math.min(canopy.z1 + .3 + C0.c0 * .5, wing.le0 + C0.c0 + 1.0), zc = za - C0.c0 / 2, w = W(zc) * .9;
    canard = { ...C0, y: Math.min(top(zc) - .1, Math.max(bot(zc) + .1, Kd === F ? C0.y : lerp(fusMid(B, zc), top(zc), .35))), s0: w, s1: w + (C0.s1 - C0.s0), le0: za, le1: za - (C0.le0 - C0.le1) }; }
  const internal = !!F.bayAt;
  const shiftN = (p, dzN) => p ? [p[0], p[1], p[2] + dzN, ...(p.length > 3 ? [p[3] + dzN] : [])] : p;
  return { ...F, length: len, fus, canopy, inlets, engines, wing, lerx, sweep, hstab, tails, ventral, canard,
    irst: N === F && K === F ? F.irst : (K.irst ? [K.irst[0], canopy.y + (K.irst[1] - cz.y), K.irst[2] + dzc] : null),
    probe: N.probe ? shiftN(N.probe, zj - nj) : null,
    gear: Wd === F ? F.gear : (F.gear ? { gy: F.gear.gy } : undefined),
    pylonsAt: internal ? F.pylonsAt : wingPylons, bayAt: internal ? F.bayAt : undefined,
    rigId: def.fuselage ?? def.body, vecId: def.engines ?? def.fuselage ?? def.body };
}
// Register (or re-register after an edit) a custom jet's geometry; drops any cached models of it.
export function useCustomModel(def) {
  if (!JET_CFG[def.fuselage ?? def.body]) return false;
  JET_CFG[def.id] = customJetCfg(def);
  for (const m of [_cache, _lod]) for (const k of [...m.keys()]) if (k.startsWith(def.id)) m.delete(k);
  return true;
}

// Materials for an aircraft type in a livery (livery.js); the livery's marks ride on the decal material.
export function liveryMaterials(ac, livery, teamColor = null) {
  const { paint, marks } = resolveLivery(ac, livery);
  const mats = makeMaterials(paint, teamColor);
  mats.decal.userData.mk = marks;
  return mats;
}

// Build a single part group (for hangar swaps)
export function buildPart(id, parts, slot, mats) {
  const ac = byId(id);
  const p = { ...defaultParts(ac), ...parts };
  const { groups, info } = ac.era === 'jet' ? buildJet(ac, p, mats) : buildProp(ac, p, mats);
  return { group: groups[slot], info };
}

// Ink outline for the anime style: one welded, smooth-normal copy of the airframe drawn as an
// inverted hull (one extra draw per aircraft). Glass, lights, flames and decals are left unlined.
const INKED = new Set(['skin', 'trim', 'accent', 'metal', 'radome', 'radomeD', 'dark', 'chrome']);
function inkHull(geos, color) {
  if (!geos.length) return null;
  const parts = geos.map(g => { const c = new THREE.BufferGeometry(); c.setAttribute('position', g.attributes.position); c.setIndex(g.index ?? [...Array(g.attributes.position.count).keys()]); return c; });
  let g = mergeGeometries(parts);
  g = mergeVertices(g, 1e-3);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, inkMaterial(color));
  m.castShadow = false; m.receiveShadow = false; m.userData.ink = true;
  return m;
}

// Flatten a model into as few meshes as possible for in-match rendering.
const _cache = new Map();
export function battleModel(id, parts, teamColor, livery = null) {
  const lv = liveryKey(livery), key = id + JSON.stringify(parts) + teamColor + lv;
  let proto = _cache.get(key);
  if (!proto) {
    const src = buildAircraft(id, parts, teamColor, livery);
    src.updateMatrixWorld(true);
    const byMat = new Map();
    const dyn = [];
    const rigSrc = [];
    src.traverse(o => {
      if (o.userData.rig) { rigSrc.push(o.geometry); return; } // root-space already (groups sit at the origin)
      if (o.userData.dynamic) { dyn.push(o); return; }
      if (!o.isMesh) return;
      let p = o, isDyn = false;
      while (p) { if (p.userData.dynamic) isDyn = true; p = p.parent; }
      if (isDyn) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      (byMat.get(o.material) ?? byMat.set(o.material, []).get(o.material)).push(g);
    });
    const body = new THREE.Group();
    const hullSrc = [];
    for (const [m, list] of byMat) {
      const mesh = new THREE.Mesh(mergeGeometries(list), m);
      mesh.castShadow = m.name !== 'glass';
      body.add(mesh);
      if (INKED.has(m.name)) hullSrc.push(mesh.geometry);
    }
    const hull = inkHull(hullSrc, teamColor ?? src.userData.mats.skin.color);
    if (hull) body.add(hull);
    const lk = id + '|' + teamColor + '|' + lv;
    if (!_lod.has(lk)) _lod.set(lk, buildLod(src, teamColor));
    proto = { body, dyn: dyn.map(d => { d.parent.remove(d); return d; }), info: src.userData.info, mats: src.userData.mats, rig: rigSrc.length ? rigProto(rigSrc) : null, ink: teamColor ?? src.userData.mats.skin.color, lod: _lod.get(lk), lodKey: lk };
    _cache.set(key, proto);
  }
  const root = new THREE.Group();
  const body = proto.body.clone();
  root.add(body);
  const props = [];
  for (const d of proto.dyn) { const c = d.clone(); root.add(c); props.push(c); }
  // lod: shared simplified geometry for this type + team; lodParts: what the near level alone draws
  root.userData = { id, info: { ...proto.info, props }, mats: proto.mats, lod: proto.lod, lodKey: proto.lodKey, lodParts: [body, ...props] };
  if (proto.rig) { const r = rigInstance(proto.rig, proto.mats.skin, proto.ink); root.add(r.mesh, r.ink); root.userData.rig = r; }
  return root;
}

// ---------- level of detail ----------
// Mid and far models for battles: the static airframe (no decals, lights, glass reflections, moving
// parts, stores, ink hull) with each material's colour baked into vertex colours, simplified by vertex
// clustering and drawn with ONE shared material, so every plane of a type + team can be instanced.
// Built once per aircraft type + team colour from the first full model of it and kept for later matches.
const _lod = new Map();
const LOD_SKIP = new Set(['decal', 'propDisc', 'navR', 'navG', 'navW']);
let _lodMat = null;
export function lodMaterial() {
  if (!_lodMat) { _lodMat = skinMaterial(0xffffff, { metal: .35, rough: .5, panel: 0 }); _lodMat.vertexColors = true; _lodMat.name = 'lod'; }
  return _lodMat;
}
function buildLod(src, teamColor) {
  const P = [], N = [], C = [], I = [];
  const col = new THREE.Color(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  src.traverse(o => {
    if (!o.isMesh || o.userData.rig || LOD_SKIP.has(o.material.name)) return;
    for (let q = o; q; q = q.parent) if (q.userData.dynamic) return;
    const m = o.material, g = o.geometry, pa = g.attributes.position, na = g.attributes.normal;
    if (!na) return;
    if (m.name === 'team') col.copy(teamColor != null ? new THREE.Color(teamColor) : m.color).multiplyScalar(.9);
    else if (m.name === 'hot') col.copy(m.emissive).multiplyScalar(.5);
    else col.copy(m.color);
    if (m.name === 'metal' || m.name === 'chrome') col.multiplyScalar(.8); // (no metalness in the shared material)
    col.r = Math.min(col.r, 1); col.g = Math.min(col.g, 1); col.b = Math.min(col.b, 1);
    nm.getNormalMatrix(o.matrixWorld);
    const base = P.length / 3;
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); P.push(v.x, v.y, v.z);
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
      C.push(col.r, col.g, col.b);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) I.push(base + g.index.getX(i));
    else for (let i = 0; i < pa.count; i++) I.push(base + i);
  });
  const len = src.userData.info.length || 12;
  const geo = c => { const g = clusterSimplify(P, N, C, I, c); g.computeBoundingSphere(); return g; };
  // welded smooth-normal copies for the (instanced) ink hull the High preset keeps on distant planes
  const hull = g => { const h = new THREE.BufferGeometry(); h.setAttribute('position', g.attributes.position); h.setIndex(g.index); const w = mergeVertices(h, 1e-3); w.computeVertexNormals(); w.userData.shared = true; return w; };
  const mid = geo(len / 70), far = geo(len / 18);
  return { mid, far, midInk: hull(mid), farInk: hull(far), ink: teamColor ?? src.userData.mats.skin.color, len, tris: I.length / 3 };
}
// Vertex clustering: vertices snap to cells of size c (position = mean of the cell), normals and colours
// are kept per cell AND dominant normal direction, so the top and bottom of a thin wing stay separate
// faces; collapsed and duplicate triangles are dropped. Fast (one pass), watertight at cell borders.
function clusterSimplify(P, N, C, I, c) {
  const nv = P.length / 3, cellOf = new Int32Array(nv), clOf = new Int32Array(nv);
  const cells = new Map(), cls = new Map(), cp = [], ck = [], cn = [], cc = [];
  for (let i = 0; i < nv; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const key = (Math.floor(x / c) + 1024) + 2048 * ((Math.floor(y / c) + 1024) + 2048 * (Math.floor(z / c) + 1024));
    let ci = cells.get(key);
    if (ci === undefined) { ci = cp.length / 4; cells.set(key, ci); cp.push(0, 0, 0, 0); }
    cp[ci * 4] += x; cp[ci * 4 + 1] += y; cp[ci * 4 + 2] += z; cp[ci * 4 + 3]++;
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const bin = ax >= ay && ax >= az ? (nx < 0 ? 1 : 0) : ay >= az ? (ny < 0 ? 3 : 2) : (nz < 0 ? 5 : 4);
    const k2 = ci * 8 + bin;
    let li = cls.get(k2);
    if (li === undefined) { li = ck.length; cls.set(k2, li); ck.push(ci); cn.push(0, 0, 0); cc.push(0, 0, 0, 0); }
    cn[li * 3] += nx; cn[li * 3 + 1] += ny; cn[li * 3 + 2] += nz;
    cc[li * 4] += C[i * 3]; cc[li * 4 + 1] += C[i * 3 + 1]; cc[li * 4 + 2] += C[i * 3 + 2]; cc[li * 4 + 3]++;
    clOf[i] = li;
  }
  const nc = ck.length, pos = new Float32Array(nc * 3), nrm = new Float32Array(nc * 3), colr = new Float32Array(nc * 3);
  for (let l = 0; l < nc; l++) {
    const ci = ck[l], k = cp[ci * 4 + 3];
    pos[l * 3] = cp[ci * 4] / k; pos[l * 3 + 1] = cp[ci * 4 + 1] / k; pos[l * 3 + 2] = cp[ci * 4 + 2] / k;
    const L = Math.hypot(cn[l * 3], cn[l * 3 + 1], cn[l * 3 + 2]) || 1;
    nrm[l * 3] = cn[l * 3] / L; nrm[l * 3 + 1] = cn[l * 3 + 1] / L; nrm[l * 3 + 2] = cn[l * 3 + 2] / L;
    const m = cc[l * 4 + 3]; colr[l * 3] = cc[l * 4] / m; colr[l * 3 + 1] = cc[l * 4 + 1] / m; colr[l * 3 + 2] = cc[l * 4 + 2] / m;
  }
  const out = [], seen = new Set();
  for (let t = 0; t < I.length; t += 3) {
    const a = clOf[I[t]], b = clOf[I[t + 1]], d = clOf[I[t + 2]];
    if (ck[a] === ck[b] || ck[b] === ck[d] || ck[a] === ck[d]) continue; // collapsed (same cell)
    const m = Math.min(a, b, d), key = m === a ? [a, b, d] : m === b ? [b, d, a] : [d, a, b], h = key[0] + ',' + key[1] + ',' + key[2];
    if (seen.has(h)) continue;
    seen.add(h); out.push(a, b, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  g.setIndex(out);
  g.userData.shared = true;
  return g;
}
