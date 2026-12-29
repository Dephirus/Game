#!/usr/bin/env python3
"""
Procedural humanoid auto-rigger & glTF 2.0 animator for Tommy's static PBR GLB (`base_basic_pbr.glb`).

Reads the static mesh, attaches an 11-bone humanoid skeleton with anatomically calibrated
smooth vertex weights (JOINTS_0 / WEIGHTS_0), and bakes 3 smooth glTF animation clips:
  - Run   (cyclic sprint: alternating legs, bent knees, opposite arms, torso twist & hip bounce)
  - Jump  (athletic leap matching salto1/salto2: wide balance arms, tucked bent knees)
  - Slide (back-slide: reclined torso, forward legs, looking ahead, lowered hips)
"""

import json
import math
import struct
import sys
from pathlib import Path

SRC_GLB = Path("/home/antigravity/Dephirus/Game/base_basic_pbr.glb")
DST_GLB = Path("/home/antigravity/Dephirus/Game/game-app/public/models/tommy.glb")


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge0 == edge1:
        return 1.0 if x >= edge1 else 0.0
    t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def euler_xyz_to_quat(rx: float, ry: float, rz: float):
    cx, sx = math.cos(rx * 0.5), math.sin(rx * 0.5)
    cy, sy = math.cos(ry * 0.5), math.sin(ry * 0.5)
    cz, sz = math.cos(rz * 0.5), math.sin(rz * 0.5)
    # Intrinsic XYZ == Extrinsic ZYX: q = qx * qy * qz
    w = cx * cy * cz - sx * sy * sz
    x = sx * cy * cz + cx * sy * sz
    y = cx * sy * cz - sx * cy * sz
    z = cx * cy * sz + sx * sy * cz
    n = math.sqrt(w * w + x * x + y * y + z * z) or 1.0
    return (x / n, y / n, z / n, w / n)


def inv_bind_translation_matrix(wx: float, wy: float, wz: float):
    # Column-major 4x4 translation matrix for (-wx, -wy, -wz)
    return [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        -wx, -wy, -wz, 1.0,
    ]


# 11-bone humanoid skeleton calibrated directly to base_basic_pbr.glb vertex anatomy:
# (name, parent_bone_idx_or_None, world_pos)
BONES = [
    ("Hips",          None, ( 0.000, 0.520, 0.020)),  # 0
    ("Spine",         0,    ( 0.000, 0.700, 0.020)),  # 1
    ("Head",          1,    ( 0.000, 1.140, 0.020)),  # 2
    ("LeftUpperArm",  1,    ( 0.185, 0.980, 0.010)),  # 3
    ("LeftForeArm",   3,    ( 0.255, 0.780, 0.010)),  # 4
    ("RightUpperArm", 1,    (-0.185, 0.980, 0.010)),  # 5
    ("RightForeArm",  5,    (-0.255, 0.780, 0.010)),  # 6
    ("LeftUpperLeg",  0,    ( 0.115, 0.480, 0.020)),  # 7
    ("LeftLowerLeg",  7,    ( 0.135, 0.300, 0.020)),  # 8
    ("RightUpperLeg", 0,    (-0.115, 0.480, 0.020)),  # 9
    ("RightLowerLeg", 9,    (-0.135, 0.300, 0.020)),  # 10
]


def compute_vertex_weights(x: float, y: float, z: float):
    """Return top-4 (joint_idx, weight) normalized pairs for a vertex in model rest pose."""
    weights = {}

    def add(j: int, w: float):
        if w > 1e-5:
            weights[j] = weights.get(j, 0.0) + w

    ax = abs(x)

    # 1. Head region (y >= 1.10)
    if y >= 1.18:
        add(2, 1.0)
    else:
        # Check if vertex belongs to hanging/angled arms (y between 0.48 and 1.06)
        arm_weight = 0.0
        if 0.47 <= y <= 1.06:
            # Anatomically measured torso-arm gap boundary |x| from histogram analysis:
            # y=0.55 -> 0.245, y=0.75 -> 0.190, y=0.98 -> 0.185
            if y < 0.75:
                t = (y - 0.50) / 0.25
                boundary_x = 0.250 * (1.0 - t) + 0.188 * t
                arm_weight = smoothstep(boundary_x - 0.015, boundary_x + 0.015, ax)
            else:
                # Smooth shoulder blend near armpit/deltoid (y=0.75..1.06)
                t = (y - 0.75) / 0.31
                boundary_x = 0.188 * (1.0 - t) + 0.170 * t
                width = 0.025 + 0.035 * t
                arm_weight = smoothstep(boundary_x - width * 0.5, boundary_x + width * 0.5, ax)
                arm_weight *= 1.0 - smoothstep(1.01, 1.07, y)

        if arm_weight > 1e-4:
            is_left = x >= 0.0
            j_upper = 3 if is_left else 5
            j_fore = 4 if is_left else 6
            # Elbow bend around y = 0.78
            fore_blend = 1.0 - smoothstep(0.73, 0.83, y)
            add(j_upper, arm_weight * (1.0 - fore_blend))
            add(j_fore, arm_weight * fore_blend)

        body_weight = 1.0 - arm_weight
        if body_weight > 1e-4:
            if y >= 0.52:
                # Upper body: Hips -> Spine -> Head
                head_blend = smoothstep(1.09, 1.18, y)
                spine_from_hips = smoothstep(0.52, 0.66, y)
                w_head = body_weight * head_blend
                w_spine = body_weight * (1.0 - head_blend) * spine_from_hips
                w_hips = body_weight * (1.0 - head_blend) * (1.0 - spine_from_hips)
                add(2, w_head)
                add(1, w_spine)
                add(0, w_hips)
            else:
                # Lower body: Hips -> Left/Right UpperLeg -> Left/Right LowerLeg (rigid sneakers below 0.24)
                hip_blend = smoothstep(0.42, 0.53, y)
                leg_w = body_weight * (1.0 - hip_blend)
                add(0, body_weight * hip_blend)

                if leg_w > 1e-4:
                    # Pure left/right separation below crotch (y < 0.36); soft blend at inner shorts above
                    if y < 0.36:
                        left_ratio = 1.0 if x >= 0.0 else 0.0
                    else:
                        left_ratio = smoothstep(-0.03, 0.03, x)
                    right_ratio = 1.0 - left_ratio

                    # Knee transition y = 0.24..0.35 (shoes y < 0.24 stay 100% rigid on LowerLeg)
                    lower_blend = 1.0 - smoothstep(0.24, 0.35, y)

                    if left_ratio > 1e-4:
                        add(7, leg_w * left_ratio * (1.0 - lower_blend))
                        add(8, leg_w * left_ratio * lower_blend)
                    if right_ratio > 1e-4:
                        add(9, leg_w * right_ratio * (1.0 - lower_blend))
                        add(10, leg_w * right_ratio * lower_blend)

    # Sort top 4 and normalize
    items = sorted(weights.items(), key=lambda kv: kv[1], reverse=True)[:4]
    total = sum(w for _, w in items) or 1.0
    joints = [0, 0, 0, 0]
    wvals = [0.0, 0.0, 0.0, 0.0]
    for i, (j, w) in enumerate(items):
        joints[i] = j
        wvals[i] = w / total
    return joints, wvals


def build_animations(joint_node_indices):
    """
    Generate keyframe data for 3 animations:
      1. Run   (0.56s loop, 16 frames + wrap frame)
      2. Jump  (0.65s pose arc)
      3. Slide (0.75s back-slide pose)
    Returns list of (name, channels_data) where each channel_data is (node_idx, path, times, values).
    """
    hips_rest = BONES[0][2]
    anims = []

    # --- 1. RUN CYCLE ---
    run_dur = 0.56
    steps = 16
    run_times = [run_dur * i / steps for i in range(steps + 1)]
    run_ch = []

    def add_rot(ch_list, bone_i, times, fn):
        vals = []
        for t in times:
            rx, ry, rz = fn(t)
            vals.extend(euler_xyz_to_quat(rx, ry, rz))
        ch_list.append((joint_node_indices[bone_i], "rotation", times, vals))

    def add_trans(ch_list, bone_i, times, fn):
        vals = []
        for t in times:
            vals.extend(fn(t))
        ch_list.append((joint_node_indices[bone_i], "translation", times, vals))

    # Hips bounce & subtle pelvic twist
    add_trans(
        run_ch, 0, run_times,
        lambda t: (
            hips_rest[0],
            hips_rest[1] + abs(math.sin((t / run_dur) * 2.0 * math.pi)) * 0.065 - 0.02,
            hips_rest[2],
        ),
    )
    add_rot(
        run_ch, 0, run_times,
        lambda t: (
            0.14,  # Athletic forward sprint lean (+X tilts +Y toward +Z)
            math.sin((t / run_dur) * 2.0 * math.pi) * 0.14,
            math.sin((t / run_dur) * 2.0 * math.pi) * 0.04,
        ),
    )
    # Spine counter-twist + slight forward lean
    add_rot(
        run_ch, 1, run_times,
        lambda t: (
            0.08,
            -math.sin((t / run_dur) * 2.0 * math.pi) * 0.18,
            0.0,
        ),
    )
    # Head stays steady looking ahead
    add_rot(
        run_ch, 2, run_times,
        lambda t: (
            -0.16,
            math.sin((t / run_dur) * 2.0 * math.pi) * 0.05,
            0.0,
        ),
    )

    # Legs (Right-Hand Rule: rx < 0 swings forward +Z; knee rx > 0 bends backward naturally!)
    def leg_upper(phase):
        return (-0.68 * math.sin(phase) - 0.08, 0.0, 0.0)

    def leg_lower(phase):
        # Bend knee strongly on backward swing / recovery, straighten near ground strike
        bend = max(0.08, 0.58 + 0.52 * math.cos(phase))
        return (bend, 0.0, 0.0)

    add_rot(run_ch, 7, run_times, lambda t: leg_upper((t / run_dur) * 2.0 * math.pi))
    add_rot(run_ch, 8, run_times, lambda t: leg_lower((t / run_dur) * 2.0 * math.pi))
    add_rot(run_ch, 9, run_times, lambda t: leg_upper((t / run_dur) * 2.0 * math.pi + math.pi))
    add_rot(run_ch, 10, run_times, lambda t: leg_lower((t / run_dur) * 2.0 * math.pi + math.pi))

    # Opposite arms pumping with bent elbows (rx < 0 swings forward; elbow rx < 0 bends forward)
    add_rot(
        run_ch, 3, run_times,
        lambda t: (-0.62 * math.sin((t / run_dur) * 2.0 * math.pi + math.pi), 0.0, 0.08),
    )
    add_rot(
        run_ch, 4, run_times,
        lambda t: (-0.65 - 0.25 * max(0.0, math.sin((t / run_dur) * 2.0 * math.pi + math.pi)), 0.0, 0.0),
    )
    add_rot(
        run_ch, 5, run_times,
        lambda t: (-0.62 * math.sin((t / run_dur) * 2.0 * math.pi), 0.0, -0.08),
    )
    add_rot(
        run_ch, 6, run_times,
        lambda t: (-0.65 - 0.25 * max(0.0, math.sin((t / run_dur) * 2.0 * math.pi)), 0.0, 0.0),
    )
    anims.append(("Run", run_ch))

    # --- 2. JUMP POSE (matching salto1.jpeg & salto2.jpeg: wide arms, asymmetric bent tucked knees!) ---
    j_times = [0.0, 0.16, 0.45, 0.65]
    jump_ch = []

    def j_interp(a, b, t):
        k = smoothstep(0.0, 0.16, t) * (1.0 - 0.25 * smoothstep(0.45, 0.65, t))
        return a + (b - a) * k

    add_trans(jump_ch, 0, j_times, lambda t: (hips_rest[0], hips_rest[1] + j_interp(0.0, 0.05, t), hips_rest[2]))
    add_rot(jump_ch, 0, j_times, lambda t: (j_interp(0.12, 0.18, t), 0.0, 0.0))
    add_rot(jump_ch, 1, j_times, lambda t: (j_interp(0.05, 0.10, t), 0.0, 0.0))
    add_rot(jump_ch, 2, j_times, lambda t: (j_interp(-0.10, -0.18, t), 0.0, 0.0))
    # Arms spread wide for balance (Left +rz, Right -rz)
    add_rot(jump_ch, 3, j_times, lambda t: (j_interp(-0.1, -0.18, t), 0.0, j_interp(0.1, 0.78, t)))
    add_rot(jump_ch, 4, j_times, lambda t: (j_interp(-0.2, -0.22, t), 0.0, 0.0))
    add_rot(jump_ch, 5, j_times, lambda t: (j_interp(-0.1, -0.18, t), 0.0, j_interp(-0.1, -0.78, t)))
    add_rot(jump_ch, 6, j_times, lambda t: (j_interp(-0.2, -0.22, t), 0.0, 0.0))
    # Asymmetric athletic knee tuck showing red Sonic sneaker soles from behind!
    add_rot(jump_ch, 7, j_times, lambda t: (j_interp(-0.2, -0.48, t), 0.0, 0.08))
    add_rot(jump_ch, 8, j_times, lambda t: (j_interp(0.2, 1.10, t), 0.0, 0.0))
    add_rot(jump_ch, 9, j_times, lambda t: (j_interp(-0.2, -0.82, t), 0.0, -0.08))
    add_rot(jump_ch, 10, j_times, lambda t: (j_interp(0.2, 1.28, t), 0.0, 0.0))
    anims.append(("Jump", jump_ch))

    # --- 3. BACK-SLIDE POSE (Scivolata sulla schiena sotto i laser alti / tubi!) ---
    s_times = [0.0, 0.14, 0.62, 0.78]
    slide_ch = []

    def s_env(t):
        return smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.62, 0.78, t))

    # Lower hips toward ground & shift slightly forward (+Z in model space, which is forward down corridor!)
    add_trans(
        slide_ch, 0, s_times,
        lambda t: (
            hips_rest[0],
            hips_rest[1] - 0.24 * s_env(t),
            hips_rest[2] + 0.30 * s_env(t),
        ),
    )
    # Recline torso smoothly backward (negative rx tilts +Y toward -Z while legs shoot forward +Z!)
    add_rot(slide_ch, 0, s_times, lambda t: (-1.04 * s_env(t), 0.0, 0.0))
    add_rot(slide_ch, 1, s_times, lambda t: (-0.08 * s_env(t), 0.0, 0.0))
    # Lift head forward so Tommy looks straight ahead under the barrier
    add_rot(slide_ch, 2, s_times, lambda t: (0.68 * s_env(t), 0.0, 0.0))
    # Arms braced out for balance
    add_rot(slide_ch, 3, s_times, lambda t: (0.35 * s_env(t), 0.0, 0.55 * s_env(t)))
    add_rot(slide_ch, 4, s_times, lambda t: (-0.30 * s_env(t), 0.0, 0.0))
    add_rot(slide_ch, 5, s_times, lambda t: (0.35 * s_env(t), 0.0, -0.55 * s_env(t)))
    add_rot(slide_ch, 6, s_times, lambda t: (-0.30 * s_env(t), 0.0, 0.0))
    # Legs extended forward (one slightly bent for dynamic parkour slide!)
    add_rot(slide_ch, 7, s_times, lambda t: (-0.12 * s_env(t), 0.0, 0.05 * s_env(t)))
    add_rot(slide_ch, 8, s_times, lambda t: (0.14 * s_env(t), 0.0, 0.0))
    add_rot(slide_ch, 9, s_times, lambda t: (-0.32 * s_env(t), 0.0, -0.05 * s_env(t)))
    add_rot(slide_ch, 10, s_times, lambda t: (0.42 * s_env(t), 0.0, 0.0))
    anims.append(("Slide", slide_ch))

    return anims


def main():
    if not SRC_GLB.exists():
        sys.exit(f"Source GLB not found: {SRC_GLB}")

    raw = SRC_GLB.read_bytes()
    magic, version, total_len = struct.unpack_from("<4sII", raw, 0)
    if magic != b"glTF" or version != 2:
        sys.exit("Unsupported GLB header")

    j_len, j_type = struct.unpack_from("<I4s", raw, 12)
    gltf = json.loads(raw[20 : 20 + j_len].decode("utf-8"))

    b_off = 20 + j_len
    b_len, b_type = struct.unpack_from("<I4s", raw, b_off)
    bin_buf = bytearray(raw[b_off + 8 : b_off + 8 + b_len])
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    def append_accessor(data_bytes: bytes, component_type: int, acc_type: str, count: int, min_v=None, max_v=None, target=None):
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        byte_offset = len(bin_buf)
        bin_buf.extend(data_bytes)
        bv = {"buffer": 0, "byteOffset": byte_offset, "byteLength": len(data_bytes)}
        if target is not None:
            bv["target"] = target
        bv_idx = len(gltf["bufferViews"])
        gltf["bufferViews"].append(bv)
        acc = {
            "bufferView": bv_idx,
            "componentType": component_type,
            "count": count,
            "type": acc_type,
        }
        if min_v is not None:
            acc["min"] = min_v
        if max_v is not None:
            acc["max"] = max_v
        acc_idx = len(gltf["accessors"])
        gltf["accessors"].append(acc)
        return acc_idx

    # Read vertex positions from mesh primitive 0
    prim = gltf["meshes"][0]["primitives"][0]
    pos_acc_idx = prim["attributes"]["POSITION"]
    pos_acc = gltf["accessors"][pos_acc_idx]
    pos_bv = gltf["bufferViews"][pos_acc["bufferView"]]
    v_count = pos_acc["count"]
    v_offset = pos_bv.get("byteOffset", 0) + pos_acc.get("byteOffset", 0)
    v_stride = pos_bv.get("byteStride", 12)

    joints_bytes = bytearray()
    weights_bytes = bytearray()
    for i in range(v_count):
        vx, vy, vz = struct.unpack_from("<fff", bin_buf, v_offset + i * v_stride)
        j4, w4 = compute_vertex_weights(vx, vy, vz)
        joints_bytes.extend(struct.pack("<4B", *j4))
        weights_bytes.extend(struct.pack("<4f", *w4))

    # Add JOINTS_0 (UNSIGNED_BYTE=5121, VEC4) and WEIGHTS_0 (FLOAT=5126, VEC4)
    joints_acc = append_accessor(bytes(joints_bytes), 5121, "VEC4", v_count, target=34962)
    weights_acc = append_accessor(bytes(weights_bytes), 5126, "VEC4", v_count, target=34962)
    prim["attributes"]["JOINTS_0"] = joints_acc
    prim["attributes"]["WEIGHTS_0"] = weights_acc

    # Build joint nodes (append after existing mesh node 0)
    base_joint_node = len(gltf["nodes"])
    joint_node_indices = [base_joint_node + i for i in range(len(BONES))]

    # Precompute children lists
    children_map = {i: [] for i in range(len(BONES))}
    for i, (_name, parent, _wpos) in enumerate(BONES):
        if parent is not None:
            children_map[parent].append(joint_node_indices[i])

    ibm_bytes = bytearray()
    for i, (name, parent, wpos) in enumerate(BONES):
        if parent is None:
            lpos = list(wpos)
        else:
            ppos = BONES[parent][2]
            lpos = [wpos[0] - ppos[0], wpos[1] - ppos[1], wpos[2] - ppos[2]]
        node = {
            "name": name,
            "translation": lpos,
            "rotation": [0.0, 0.0, 0.0, 1.0],
        }
        if children_map[i]:
            node["children"] = children_map[i]
        gltf["nodes"].append(node)
        ibm_bytes.extend(struct.pack("<16f", *inv_bind_translation_matrix(*wpos)))

    ibm_acc = append_accessor(bytes(ibm_bytes), 5126, "MAT4", len(BONES))

    gltf["skins"] = [
        {
            "name": "TommySkeleton",
            "inverseBindMatrices": ibm_acc,
            "skeleton": joint_node_indices[0],
            "joints": joint_node_indices,
        }
    ]
    # Attach skin 0 to the mesh node (node 0) and include root joint Hips in scene 0
    gltf["nodes"][0]["skin"] = 0
    if joint_node_indices[0] not in gltf["scenes"][0]["nodes"]:
        gltf["scenes"][0]["nodes"].append(joint_node_indices[0])

    # Bake 3 animations (Run, Jump, Slide)
    anims_def = build_animations(joint_node_indices)
    gltf["animations"] = []
    for anim_name, ch_list in anims_def:
        channels = []
        samplers = []
        time_cache = {}
        for node_idx, path, times, values in ch_list:
            t_key = tuple(times)
            if t_key not in time_cache:
                t_bytes = struct.pack(f"<{len(times)}f", *times)
                time_cache[t_key] = append_accessor(
                    t_bytes, 5126, "SCALAR", len(times), min_v=[min(times)], max_v=[max(times)]
                )
            in_acc = time_cache[t_key]
            acc_type = "VEC4" if path == "rotation" else "VEC3"
            v_bytes = struct.pack(f"<{len(values)}f", *values)
            out_acc = append_accessor(v_bytes, 5126, acc_type, len(times))
            s_idx = len(samplers)
            samplers.append({"input": in_acc, "interpolation": "LINEAR", "output": out_acc})
            channels.append({"sampler": s_idx, "target": {"node": node_idx, "path": path}})
        gltf["animations"].append({"name": anim_name, "channels": channels, "samplers": samplers})

    # Pad binary buffer to 4-byte boundary & update buffer byteLength
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    gltf["buffers"][0]["byteLength"] = len(bin_buf)

    # Encode JSON chunk padded with spaces to 4-byte boundary
    json_bytes = bytearray(json.dumps(gltf, separators=(",", ":")).encode("utf-8"))
    while len(json_bytes) % 4 != 0:
        json_bytes.append(0x20)

    out_total = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    out = bytearray()
    out.extend(struct.pack("<4sII", b"glTF", 2, out_total))
    out.extend(struct.pack("<I4s", len(json_bytes), b"JSON"))
    out.extend(json_bytes)
    out.extend(struct.pack("<I4s", len(bin_buf), b"BIN\x00"))
    out.extend(bin_buf)

    DST_GLB.parent.mkdir(parents=True, exist_ok=True)
    DST_GLB.write_bytes(bytes(out))
    print(f"Successfully rigged & animated {DST_GLB} ({len(out):,} bytes)")
    print(f"  Bones: {len(BONES)} | Vertices skinned: {v_count}")
    print(f"  Animations baked: {[a['name'] for a in gltf['animations']]}")


if __name__ == "__main__":
    main()
