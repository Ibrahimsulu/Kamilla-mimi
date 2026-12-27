import * as THREE from 'three'
import { rng32 } from '../utils/typographyPlacement'

const CELL = 256, VARIANTS = 4, SPECIES = 4

function stem(ctx, x, y, tipX, tipY, bend, width, color) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo((x + tipX) * 0.5 + bend, (y + tipY) * 0.5, tipX, tipY)
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke()
}

function leaf(ctx, x, y, dx, dy, width, color) {
  const length = Math.hypot(dx,dy), nx = -dy * width / length, ny = dx * width / length
  ctx.beginPath(); ctx.moveTo(x,y)
  ctx.quadraticCurveTo(x+0.48*dx+nx,y+0.48*dy+ny,x+dx,y+dy)
  ctx.quadraticCurveTo(x+0.49*dx-0.65*nx,y+0.49*dy-0.65*ny,x,y)
  ctx.fillStyle = color; ctx.fill()
}

function oval(ctx, x, y, rx, ry, angle, color) {
  ctx.beginPath(); ctx.ellipse(x,y,rx,ry,angle,0,2*Math.PI)
  ctx.fillStyle = color; ctx.fill()
}

function daisies(ctx, random) {
  for (let i = 0; i < 8; i++) {
    const x = 35 + i * 24 + 12 * random(), y = 53 + random() * 83
    const foot = 113 + 28 * random()
    stem(ctx,foot,218,x,y,9,1.8,'#588158')
    for (let j = 1; j < 4; j++) {
      const f = j / 5, side = j % 2 ? 1 : -1
      leaf(ctx,foot+(x-foot)*f,215+(y-215)*f,side*(12+random()*14),-11-random()*10,3.1,'#759665')
    }
    const radius = 10 + random()*7, angle = (random()-.5)*0.78
    ctx.save(); ctx.translate(x,y); ctx.rotate(angle); ctx.scale(1,0.56+0.36*random())
    for (let j = 0; j < 15; j++) {
      ctx.save(); ctx.rotate(j*2*Math.PI/15)
      oval(ctx,0,-radius*0.57,2.3+0.35*random(),radius*0.52,0,j%3?'#fff2d0':'#eadcbb')
      ctx.restore()
    }
    oval(ctx,0,0,radius*.29,radius*.27,0,'#c38731')
    oval(ctx,-.6,-.8,radius*.21,radius*.18,0,'#f4c961')
    ctx.restore()
  }
}

function lavender(ctx, random) {
  for (let i = 0; i < 12; i++) {
    const foot = 117 + random()*22, x = 32 + i*17 + 10*random(), y = 24 + random()*83
    stem(ctx,foot,220,x,y,4,1.65,'#678477')
    for (let j = 1; j <= 3; j++) {
      const f = j/5
      leaf(ctx,foot+(x-foot)*f,218+(y-218)*f,(i+j)%2?9:-13,-18,1.8,'#90a392')
    }
    for (let j = 0; j < 9; j++) {
      const f = j / 9, cy = y + j * 3.75, cx = x + (foot-x)*(cy-y)/(218-y)
      const reach = 1.2 + 3.8*Math.sin(Math.PI*(.06+.85*f))
      for (const side of [-1,1]) {
        oval(ctx,cx+side*reach*.52,cy,2.2,3.2+f,-side*.46,j%2?'#8262a9':'#705796')
        oval(ctx,cx+side*reach*.64-.5,cy-1,1.4,2,-side*.45,j%3?'#b59ccb':'#d1b5da')
      }
    }
  }
}

function grasses(ctx, random) {
  for (let i = 0; i < 27; i++) {
    const x = 112 + random()*32, dx = (random()-.5)*155
    leaf(ctx,x,219,dx,-42-random()*86,1.2+random()*1.5,i%4?'#829868':'#b2a96d')
  }
  for (let i = 0; i < 12; i++) {
    const x = 35+random()*180, y = 38+random()*84, foot = 115+28*random()
    stem(ctx,foot,219,x,y,9,1.35,'#a0a16d')
    for (let j = 0; j < 8; j++) {
      const cy = y+3.6*j, cx = x+(foot-x)*(cy-y)/(219-y), side = j%2?1:-1
      leaf(ctx,cx,cy,side*(3.5+j*.28),-5.4,1.7,j%3?'#d1b779':'#b89866')
    }
  }
}

function cypress(ctx, random) {
  ctx.fillStyle = '#5e5143'; ctx.fillRect(123,168,8,55)
  const sway = 8*(random()-.5)
  function crown(t) { return (6 + 27 * Math.sin(t*Math.PI*.90)**0.66) * Math.min(1, 0.012+8*t) * Math.min(1,0.12+7*(1-t)) }
  const shade = ctx.createLinearGradient(96,0,165,0)
  shade.addColorStop(0,'#657d69'); shade.addColorStop(.39,'#435e50'); shade.addColorStop(1,'#29493f')
  ctx.beginPath()
  for (let i = 0; i <= 40; i++) {
    const t=i/40, cx=128+sway*(1-t)
    if (i===0) ctx.moveTo(cx,15)
    ctx.lineTo(cx-crown(t)*(0.93+.12*random()),15+180*t)
  }
  for (let i=40;i>=0;i--) {
    const t=i/40
    ctx.lineTo(128+sway*(1-t)+crown(t)*(0.93+.12*random()),15+180*t)
  }
  ctx.closePath(); ctx.fillStyle=shade; ctx.fill()
  for (let i=0;i<690;i++) {
    const t=random(), side=2*random()-1, x=128+sway*(1-t)+side*crown(t), y=15+180*t
    leaf(ctx,x,y,side*(0.4+2.4*random()),-2-random()*4,0.85,side < -0.12 ? '#718571':'#3f6250')
  }
}

export function makeMeadowAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = CELL*VARIANTS; canvas.height = CELL*SPECIES
  const ctx = canvas.getContext('2d'), species = [daisies, lavender, grasses, cypress]
  ctx.lineCap = 'round'
  species.forEach((draw, row) => {
    for (let col=0;col<VARIANTS;col++) {
      ctx.save()
      ctx.translate(col*CELL,(SPECIES-1-row)*CELL)
      draw(ctx, rng32(1701 + row*91 + col*7))
      ctx.restore()
    }
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  return texture
}
