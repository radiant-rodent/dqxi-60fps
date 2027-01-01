"""DQ XI (3DS) 60 fps patch: one extra, interpolated picture per game tick. See README.md."""
import re,struct
import keystone
BASE=0x100000
HEAP3=0x7F502C            # base address of the third fixed heap, set by InitHeaps
CUT=0x20000               # bytes taken from its unused end
# Code space: the game contains some functions twice, byte for byte the same. The second copy
# becomes a jump to the first one and its body is free: copy: (first one, bytes of the copy)
TWINS={0x7208B4:(0x720490,1060),0x3A1CEC:(0x1A3CA4,452),0x2B3F94:(0x1A3CA4,452),0x4CE6E8:(0x4780D8,544)}
REGIONS={'A':(0x7208B8,1056),'B':(0x3A1CF0,448),'C':(0x2B3F98,448),'D':(0x4CE6EC,540)}
EQU=dict(FLAG=0,IDX=4,PREV=8,TARR=0xC,TEND=0x10,TLAST=0x14,SKIP=0x18,BACK=0x1C,GOOD=0x20,DREW=0x24,NH=0x28,NMAIN=0x2C,MISS=0x30,TMAIN=0x34,TH=0x38,PEAK=0x3C)
S_OF="""
    ldr {r}, {l}
    ldr {r}, [{r}]
    add {r}, {r}, #0x2E0000
"""
def S(r,l): return S_OF.format(r=r,l=l)
SRC={}
SRC['tick']=('A',f"""
    push {{r3-r11, lr}}
    {S('r4','heap3')}
    mov r7, r6
    svc #0x28
    mov r8, r0
    ldr r1, [r4, #TLAST]
    str r8, [r4, #TLAST]
    sub r9, r8, r1
    ldr r0, [r4, #TARR]
    ldr r1, [r4, #TEND]
    sub r10, r0, r1
    str r10, [r4, #TMAIN]
    ldr r0, [r4, #NMAIN]
    add r0, r0, #1
    str r0, [r4, #NMAIN]
    ldr r0, [r4, #DREW]
    cmp r0, #0
    beq nodrew
    ldr r0, lim_cycle
    cmp r9, r0
    ldr r1, [r4, #BACK]
    bhi miss
    ldr r0, [r4, #GOOD]
    add r0, r0, #1
    cmp r0, #128
    lsrhs r1, r1, #1
    movhs r0, #0
    str r0, [r4, #GOOD]
    str r1, [r4, #BACK]
    b nodrew
miss:
    lsls r1, r1, #1
    moveq r1, #8
    cmp r1, #512
    movhi r1, #512
    str r1, [r4, #BACK]
    str r1, [r4, #SKIP]
    mov r0, #0
    str r0, [r4, #GOOD]
    ldr r0, [r4, #MISS]
    add r0, r0, #1
    str r0, [r4, #MISS]
nodrew:
    mov r0, #0
    str r0, [r4, #DREW]
    bl @load
    bhi noh
    ldr r0, [r4, #SKIP]
    subs r0, r0, #1
    strhs r0, [r4, #SKIP]
    bhs noh
    ldr r0, tasks
    ldr r1, [r0]
    ldr r2, [r0, #4]
    ldr r3, rpvt
find:
    ldr r5, [r2]
    ldr r2, [r2, #4]
    cmp r5, r1
    beq noh
    ldr r0, [r5]
    cmp r0, r3
    bne find
    ldrb r0, [r5, #0x85]
    cmp r0, #0
    beq noh
    bl @room
    bhi noh
    bl @ready
    bhi noh
    ldr r6, [r5, #0x88]
    bl @interp2d
    bl @interp
    add r6, r6, #0x1000
    mov r0, #1
    str r0, [r4, #FLAG]
    mov r1, #0
    ldr r9, [r6, #0x310]
    str r1, [r6, #0x310]
    ldr r10, [r5, #0xb0]
    str r1, [r5, #0xb0]
    mov r0, r5
    bl #0x2D2D9C
    str r10, [r5, #0xb0]
    str r9, [r6, #0x310]
    mov r0, #0
    str r0, [r4, #FLAG]
    bl @restore
    bl @restore2d
    svc #0x28
    sub r0, r0, r8
    str r0, [r4, #TH]
    add r11, r7, #0x1e8
    ldm r11, {{r9, r10}}
    mov r0, #0
    str r0, [r11]
    str r0, [r11, #4]
    mov r0, #1
    strb r0, [r11, #9]
    mov r0, r7
    mov r1, #7
    mov r2, #7
    bl #0x104DC0
    stm r11, {{r9, r10}}
    mov r0, r7
    bl #0x109E28
    mov r0, #1
    str r0, [r4, #DREW]
    ldr r0, [r4, #NH]
    add r0, r0, #1
    str r0, [r4, #NH]
    b fin
noh:
    mov r0, #0
    str r0, [r4, #PREV]
fin:
    svc #0x28
    str r0, [r4, #TEND]
    pop {{r3-r11, lr}}
    b #0x101FE0
heap3: .word {HEAP3}
lim_cycle: .word 11166666
tasks: .word 0x7CF324
rpvt: .word 0x7605E4
""")
SRC['interp']=('A',f"""
    push {{r3-r11, lr}}
    vpush {{d8-d15}}
    mov r11, r6
    ldr r0, [r4, #IDX]
    eor r0, r0, #1
    str r0, [r4, #IDX]
    cmp r0, #0
    addeq r9, r4, #0x1000
    addne r9, r4, #0x10800
    mov r6, r9
    ldr r8, [r4, #PREV]
    vldr s30, half
    vldr s31, four
    mov r5, #0
views:
    rsb r0, r5, r5, lsl #5
    add r0, r11, r0, lsl #2
    add r0, r0, #0x750
    add r0, r0, #4
    mov r1, #1
    mov r2, #1
    bl @chunk
    add r5, r5, #1
    cmp r5, #3
    blo views
    add r11, r11, #0x2a4
    mov r5, #7
lists:
    ldr r7, [r11, #4]
models:
    ldr r10, [r7]
    ldr r0, [r11]
    cmp r10, r0
    beq nextlist
    ldr r7, [r7, #4]
    add r0, r10, #0x78
    mov r1, #0
    str r1, [r6]
    mov r3, r9
dup:
    ldr r1, [r3]
    cmp r1, r0
    beq models
    cmp r1, #0
    ldr r2, [r3, #4]
    addne r2, r2, r2, lsl #1
    addne r3, r3, r2, lsl #4
    addne r3, r3, #8
    bne dup
    mov r1, #1
    mov r2, #0
    bl @chunk
    ldr r0, [r10, #0x48]
    ldr r1, [r10, #0x4c]
    mov r2, #0
    bl @chunk
    b models
nextlist:
    add r11, r11, #0xc
    subs r5, r5, #1
    bne lists
    mov r0, #0
    str r0, [r6]
    str r9, [r4, #PREV]
    vpop {{d8-d15}}
    pop {{r3-r11, pc}}
half: .float 0.5
four: .float 4.0
""")
# r0 src, r1 count, r2 1 = camera; r6 write ptr, r8 previous buffer or 0, r9 buffer start
SRC['chunk']=('B',"""
    cmp r1, #0
    cmpne r0, #0
    bxeq lr
    push {r4, r5, r10, lr}
    add r3, r1, r1, lsl #1
    add r3, r6, r3, lsl #4
    add r3, r3, #0x100
    add ip, r9, #0xF600
    cmp r3, ip
    bhs cout
    movs r3, r8
    beq cgo
cfind:
    ldm r3!, {r4, r5}
    cmp r4, #0
    moveq r3, #0
    beq cgo
    cmp r4, r0
    cmpeq r5, r1
    beq cgo
    add r5, r5, r5, lsl #1
    add r3, r3, r5, lsl #4
    b cfind
cgo:
    stm r6!, {r0, r1}
cmat:
    vldm r0, {s0-s11}
    vstmia r6!, {s0-s11}
    cmp r3, #0
    beq cnext
    vldmia r3!, {s12-s23}
    bl @check
    bhi cnext
    vadd.f32 s0, s0, s12
    vadd.f32 s1, s1, s13
    vadd.f32 s2, s2, s14
    vadd.f32 s3, s3, s15
    vadd.f32 s4, s4, s16
    vadd.f32 s5, s5, s17
    vadd.f32 s6, s6, s18
    vadd.f32 s7, s7, s19
    vadd.f32 s8, s8, s20
    vadd.f32 s9, s9, s21
    vadd.f32 s10, s10, s22
    vadd.f32 s11, s11, s23
    vmul.f32 s0, s0, s30
    vmul.f32 s1, s1, s30
    vmul.f32 s2, s2, s30
    vmul.f32 s3, s3, s30
    vmul.f32 s4, s4, s30
    vmul.f32 s5, s5, s30
    vmul.f32 s6, s6, s30
    vmul.f32 s7, s7, s30
    vmul.f32 s8, s8, s30
    vmul.f32 s9, s9, s30
    vmul.f32 s10, s10, s30
    vmul.f32 s11, s11, s30
    cmp r2, #0
    blne @rigid
    vstm r0, {s0-s11}
cnext:
    add r0, r0, #0x30
    subs r1, r1, #1
    bne cmat
cout:
    pop {r4, r5, r10, pc}
""")
# flags "hi" = jump cut (turned > ~75 degrees or moved > 2 m): keep the current matrix
SRC['check']=('A',"""
    vmul.f32 s24, s0, s0
    vmul.f32 s25, s0, s12
    vmla.f32 s24, s5, s5
    vmla.f32 s25, s5, s17
    vmla.f32 s24, s10, s10
    vmla.f32 s25, s10, s22
    vmla.f32 s24, s1, s1
    vmla.f32 s25, s1, s13
    vmla.f32 s24, s2, s2
    vmla.f32 s25, s2, s14
    vmla.f32 s24, s4, s4
    vmla.f32 s25, s4, s16
    vmla.f32 s24, s6, s6
    vmla.f32 s25, s6, s18
    vmla.f32 s24, s8, s8
    vmla.f32 s25, s8, s20
    vmla.f32 s24, s9, s9
    vmla.f32 s25, s9, s21
    vmul.f32 s24, s24, s30
    vcmp.f32 s24, s25
    vmrs apsr_nzcv, fpscr
    bxhi lr
    cmp r2, #0
    bne @eye
    vsub.f32 s26, s3, s15
    vsub.f32 s27, s7, s19
    vsub.f32 s28, s11, s23
dist:
    vmul.f32 s26, s26, s26
    vmla.f32 s26, s27, s27
    vmla.f32 s26, s28, s28
    vcmp.f32 s26, s31
    vmrs apsr_nzcv, fpscr
    bx lr
""")
SRC['eye']=('B',"""
    vmul.f32 s26, s0, s3
    vmla.f32 s26, s4, s7
    vmla.f32 s26, s8, s11
    vmls.f32 s26, s12, s15
    vmls.f32 s26, s16, s19
    vmls.f32 s26, s20, s23
    vmul.f32 s27, s1, s3
    vmla.f32 s27, s5, s7
    vmla.f32 s27, s9, s11
    vmls.f32 s27, s13, s15
    vmls.f32 s27, s17, s19
    vmls.f32 s27, s21, s23
    vmul.f32 s28, s2, s3
    vmla.f32 s28, s6, s7
    vmla.f32 s28, s10, s11
    vmls.f32 s28, s14, s15
    vmls.f32 s28, s18, s19
    vmls.f32 s28, s22, s23
    b @check+0x6C
""")
# The average of two turned cameras is not a pure rotation any more: it shrinks a little. The game
# places characters with the camera's position, worked out in a way that needs a pure rotation, so
# they jumped sideways: the faster the turn and the further from the map's origin, the more. Makes
# a rotation of s0-s11 again, seen from halfway between the two positions. In: s0-s11 average,
# s12-s23 previous camera, current one at r6-0x30, s24/s25 from check (equal = not turned)
SRC['rigid']=('D',"""
    vadd.f32 s24, s24, s24
    vcmp.f32 s25, s24
    vmrs apsr_nzcv, fpscr
    bxeq lr
    vmul.f32 s24, s12, s15
    vmla.f32 s24, s16, s19
    vmla.f32 s24, s20, s23
    vmul.f32 s25, s13, s15
    vmla.f32 s25, s17, s19
    vmla.f32 s25, s21, s23
    vmul.f32 s26, s14, s15
    vmla.f32 s26, s18, s19
    vmla.f32 s26, s22, s23
    sub ip, r6, #0x30
    vldm ip, {s12-s23}
    vmla.f32 s24, s12, s15
    vmla.f32 s24, s16, s19
    vmla.f32 s24, s20, s23
    vmla.f32 s25, s13, s15
    vmla.f32 s25, s17, s19
    vmla.f32 s25, s21, s23
    vmla.f32 s26, s14, s15
    vmla.f32 s26, s18, s19
    vmla.f32 s26, s22, s23
    vmul.f32 s24, s24, s30
    vmul.f32 s25, s25, s30
    vmul.f32 s26, s26, s30
    vldr s29, one
    vmul.f32 s27, s8, s8
    vmla.f32 s27, s9, s9
    vmla.f32 s27, s10, s10
    vsqrt.f32 s27, s27
    vdiv.f32 s27, s29, s27
    vmul.f32 s8, s8, s27
    vmul.f32 s9, s9, s27
    vmul.f32 s10, s10, s27
    vmul.f32 s0, s5, s10
    vmls.f32 s0, s6, s9
    vmul.f32 s1, s6, s8
    vmls.f32 s1, s4, s10
    vmul.f32 s2, s4, s9
    vmls.f32 s2, s5, s8
    vmul.f32 s27, s0, s0
    vmla.f32 s27, s1, s1
    vmla.f32 s27, s2, s2
    vsqrt.f32 s27, s27
    vdiv.f32 s27, s29, s27
    vmul.f32 s0, s0, s27
    vmul.f32 s1, s1, s27
    vmul.f32 s2, s2, s27
    vmul.f32 s4, s9, s2
    vmls.f32 s4, s10, s1
    vmul.f32 s5, s10, s0
    vmls.f32 s5, s8, s2
    vmul.f32 s6, s8, s1
    vmls.f32 s6, s9, s0
    vmul.f32 s3, s0, s24
    vmla.f32 s3, s1, s25
    vmla.f32 s3, s2, s26
    vmul.f32 s7, s4, s24
    vmla.f32 s7, s5, s25
    vmla.f32 s7, s6, s26
    vmul.f32 s11, s8, s24
    vmla.f32 s11, s9, s25
    vmla.f32 s11, s10, s26
    bx lr
one: .float 1.0
""")
SRC['restore']=('A',"""
    ldr r0, [r4, #PREV]
rrec:
    ldm r0!, {r1, r2}
    cmp r1, #0
    bxeq lr
rmat:
    vldmia r0!, {s0-s11}
    vstmia r1!, {s0-s11}
    subs r2, r2, #1
    bne rmat
    b rrec
""")
SRC['present']=('A',f"""
    push {{r0-r2, lr}}
    svc #0x28
    {S('r3','h3')}
    str r0, [r3, #TARR]
    pop {{r0-r2, lr}}
    b #0x104DC0
h3: .word {HEAP3}
""")
SRC['endframe']=('A',f"""
    {S('r1','h3')}
    ldr r1, [r1]
    cmp r1, #0
    beq #0x2D3078
    push {{r3, lr}}
    bl @quads
    mov r0, sp
    bl #0x6F2394
    ldr r0, [r0]
    mov r1, #0
    str r1, [r0, #0x2c]
    str r1, [r0, #0x30]
    pop {{r3, pc}}
h3: .word {HEAP3}
""")
SRC['flip']=('A',f"""
    {S('r1','h3')}
    ldr r1, [r1]
    cmp r1, #0
    beq #0x569C94
    bx lr
h3: .word {HEAP3}
""")
# 2D mode: tile map scroll (R+0xF5C, two ints, map at R+0xF54) and the three sprite lists (R+0x304:
# behind, R+0x310: people and things, R+0x31C: lights and what is on top; screen position as two
# shorts at +0x1C). r4 = state, r6 = renderer; runs before interp (IDX not flipped yet)
# table: map, x, y, then (sprite, position)..., 0
SRC['interp2d']=('C',"""
    push {r3-r11, lr}
    ldr r0, [r4, #IDX]
    add r8, r4, #0x100
    add r9, r4, #0x800
    cmp r0, #0
    moveq r0, r8
    moveq r8, r9
    moveq r9, r0
    ldr r0, [r4, #PREV]
    cmp r0, #0
    moveq r9, #0
    add r5, r6, #0xf50
    ldr r0, [r5, #4]
    ldr r1, [r5, #0xc]
    ldr r2, [r5, #0x10]
    stm r8!, {r0, r1, r2}
    cmp r9, #0
    beq sprites
    ldm r9!, {r3, r10, r11}
    cmp r3, r0
    movne r9, #0
    bne sprites
    sub r0, r1, r10
    sub r3, r2, r11
    add r0, r0, #40
    add r3, r3, #40
    cmp r0, #80
    cmpls r3, #80
    movhi r9, #0
    bhi sprites
    add r1, r1, r10
    add r2, r2, r11
    asr r1, r1, #1
    asr r2, r2, #1
    str r1, [r5, #0xc]
    str r2, [r5, #0x10]
sprites:
    add lr, r6, #0x328
    add r7, r6, #0x304
    mov r6, #220
slist:
    ldr r5, [r7, #4]
nexts:
    ldr r0, [r5]
    ldr r1, [r7]
    cmp r0, r1
    addeq r7, r7, #0xc
    beq ends
    subs r6, r6, #1
    beq done
    ldr r5, [r5, #4]
    ldr r1, [r0, #0x1c]
    stm r8!, {r0, r1}
    movs r2, r9
    beq nexts
finds:
    ldm r2!, {r3, r10}
    cmp r3, #0
    beq nexts
    cmp r3, r0
    bne finds
    sxth r2, r1
    sxth r3, r10
    asr r1, r1, #16
    asr r10, r10, #16
    sub r11, r2, r3
    add r11, r11, #40
    cmp r11, #80
    sub r11, r1, r10
    add r11, r11, #40
    cmpls r11, #80
    bhi nexts
    add r2, r2, r3
    add r2, r2, #1
    asr r2, r2, #1
    add r1, r1, r10
    add r1, r1, #1
    asr r1, r1, #1
    strh r2, [r0, #0x1c]
    strh r1, [r0, #0x1e]
    b nexts
ends:
    cmp r7, lr
    bne slist
done:
    mov r0, #0
    str r0, [r8]
    pop {r3-r11, pc}
""")
SRC['restore2d']=('C',"""
    ldr r0, [r4, #IDX]
    cmp r0, #0
    addne r0, r4, #0x800
    addeq r0, r4, #0x100
    ldr r1, [r5, #0x88]
    add r1, r1, #0xf50
    ldm r0!, {r2, r3, ip}
    str r3, [r1, #0xc]
    str ip, [r1, #0x10]
r2d:
    ldm r0!, {r1, r2}
    cmp r1, #0
    bxeq lr
    str r2, [r1, #0x1c]
    b r2d
""")
# The extra picture fills the tick's text buffers a second time: only if they are at most
# half full (flags "hi" = no room). r5 = render task
SRC['room']=('B',"""
    ldr r0, [r5, #0xa4]
    ldrb r1, [r0, #0x18]
    add r1, r1, r1, lsl #1
    add r0, r0, r1, lsl #2
    ldm r0, {r1, r2, r3}
    sub r2, r2, r1
    cmp r2, r3, lsr #1
    bxhi lr
    ldr r0, [r5, #0xa0]
    ldrb r1, [r0, #0x19]
    add r1, r1, r1, lsl #1
    add r0, r0, r1, lsl #2
    ldm r0, {r1, r2, r3}
    sub r2, r2, r1
    cmp r2, r3, lsr #1
    bx lr
""")
# Models the game has just loaded wait in a list (two at R+0xE88, 28 bytes each: start, next free,
# size, ...; number of the current one at R+0xEC0) until the next normal picture copies them to video
# memory. Drawn before that, the graphics chip gets whatever was there and can stop for good (changing
# the party line-up froze): no extra picture while something waits. r5 = render task. Flags "hi" = wait
SRC['ready']=('D',"""
    ldr r0, [r5, #0x88]
    add r0, r0, #0xe80
    ldrb r1, [r0, #0x40]
    rsb r1, r1, r1, lsl #3
    add r0, r0, r1, lsl #2
    ldr r1, [r0, #0xc]
    ldr r0, [r0, #8]
    cmp r1, r0
    bx lr
""")
# The two quad lists (R+0x90, room for 0x1C00 quads each, number of the current one at +0x18): the
# extra picture takes the other list and starts it empty, as the game does for every picture. Both
# in one list do not fit in crowded 2D scenes. The game's next picture flips back. r0 = render task
SRC['quads']=('B',"""
    ldr r1, [r0, #0x90]
    ldrb r2, [r1, #0x18]
    strb r2, [r1, #0x19]
    eor r2, r2, #1
    strb r2, [r1, #0x18]
    add r2, r2, r2, lsl #1
    add r1, r1, r2, lsl #2
    mov r2, #0
    str r2, [r1, #4]
    str r2, [r1, #8]
    bx lr
""")
# Will the next tick (r10 = how long the last one took) and the extra picture each fit into one
# screen refresh? Judged by recent peaks that fade within a few seconds. Flags "hi" = no
SRC['load']=('C',"""
    ldr r0, [r4, #PEAK]
    sub r0, r0, r0, lsr #6
    cmp r10, #0x1000000
    movhi r10, #0x1000000
    cmp r10, r0
    movhi r0, r10
    str r0, [r4, #PEAK]
    ldr r1, [r4, #TH]
    sub r1, r1, r1, lsr #6
    str r1, [r4, #TH]
    ldr r2, lim_main
    cmp r0, r2
    cmpls r1, r2
    bx lr
lim_main: .word 4182536
""")
HOOKS={0x1024D4:(0xEAFFFEC1,'b @tick'),0x102488:(0xEB000A4C,'bl @present'),0x2D2DB0:(0xEB0000B0,'bl @endframe'),0x2D3044:(0xEB0A5B12,'bl @flip')}
HEAPFIX=(0x102F7C,0xE3A02603,0xE3A0282E)     # mov r2, #0x300000 -> #0x2E0000 (the heap's base step stays)
def _asm(txt,addr,sym):
    for k,v in EQU.items(): txt=re.sub(r'#%s\b'%k,'#%d'%v,txt)
    def f(m):
        a=sym.get(m[1],addr+0x40)+(int(m[2],16) if m[2] else 0); return '#0x%X'%a
    txt=re.sub(r'@(\w+)(?:\+0x([0-9A-F]+))?',f,txt)
    ks=keystone.Ks(keystone.KS_ARCH_ARM,keystone.KS_MODE_ARM)
    b,_=ks.asm(txt,addr); return bytes(b)
def build(regions=REGIONS):
    sym={}
    for _ in range(3):
        pos={k:a for k,(a,n) in regions.items()}; out={}
        for n,(r,t) in SRC.items():
            sym[n]=pos[r]; b=_asm(t,pos[r],sym); out[n]=(pos[r],b); pos[r]+=len(b)
    use={k:(pos[k]-a,n) for k,(a,n) in regions.items()}
    assert all(u<=n for u,n in use.values()),use
    return sym,out,use
def patch(code):
    c=bytearray(code); sym,out,use=build()
    def w(a): return struct.unpack_from('<I',c,a-BASE)[0]
    for a,(old,t) in HOOKS.items():
        assert w(a)==old,(hex(a),hex(w(a))); c[a-BASE:a-BASE+4]=_asm(t,a,sym)
    a,old,new=HEAPFIX; assert w(a)==old; struct.pack_into('<I',c,a-BASE,new)
    for a,(t,n) in TWINS.items(): c[a-BASE:a-BASE+4]=_asm('b #0x%X'%t,a,sym)
    for n,(a,b) in out.items(): c[a-BASE:a-BASE+len(b)]=b
    return bytes(c)
if __name__=='__main__':
    import sys,os,json,hashlib
    if len(sys.argv)!=2: sys.exit('usage: python fps60.py CODE    (decompressed code.bin of the game version; writes ../code/)')
    code=open(sys.argv[1],'rb').read(); new=patch(code); sym,out,use=build()
    d=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','code'); os.makedirs(d,exist_ok=True)
    open(os.path.join(d,'code.bin'),'wb').write(new)
    f=os.path.join(d,'edits.json'); e=json.load(open(f)) if os.path.exists(f) else {}
    e['base_sha256']=hashlib.sha256(code).hexdigest(); json.dump(e,open(f,'w'),indent=1)
    print('ok',use)
