# Infinite Yajilin — Puzzle Generation Design

> Algorithm specification · v1.0  
> 面向可离线运行、可持续生成新题目的 Yajilin Player。本文是实现规范与实验计划，不代表算法已经完成性能验证。

## 1. Objectives

- 支持至少 12×12 的盘面，默认尺寸为 12×12、15×15、18×18、20×20；25×25 为后续实验尺寸。
- 每道发布的题目严格符合标准 Yajilin 规则，且黑格与无向环路线段整体具有唯一解。
- 线索数量适中，分布自然；避免线索与边缘围成无意义的小封闭区域、死胡同或单点瓶颈。
- 环路充分利用整个盘面，避免实际解题区域明显小于标称尺寸。
- 通过人类逻辑求解器评估难度、筛选题目，并复用推理过程作为提示系统。
- 支持 seeded random generation、题目复现、离线生成、取消操作及本地缓存；不依赖外部 API 或服务端。

**优先级：** 规则正确性与唯一性 > 生成成功率和性能 > 拓扑与空间质量 > 难度与美学优化。生成器可以失败或超时，但不得输出未经验证的题目。严格拓扑限制是本项目的质量政策，不是 Yajilin 的规则。

## 2. Puzzle Rules & Representation

采用标准 Yajilin（非特殊变体）：线索格包含一个方向与非负整数，数字统计从该格沿指定方向直到边界的所有黑格，中间遇到其他线索格不截断统计。黑格不得正交相邻；所有既非线索格也非黑格的格子必须由一条不自交、不分叉、不重复经过格子的非空闭合环路覆盖。

定义：

- `H, W, N = H * W`：行数、列数、总格数。
- `C`：线索格集合；`B`：黑格集合；`L`：环路格集合。
- `E`：所有正交相邻格子组成的无向边集合；`X ⊆ E`：实际环路线段。
- `Ray(v, d)`：从格子 `v` 出发沿 `d` 方向、不含起点、直至边界的所有格子。
- `P = (H, W, clues)`：玩家可见题面；`S = (B, X)`：完整答案。

内部数据结构建议：

```ts
type Direction = 'N' | 'E' | 'S' | 'W';
type CellId = number; // row * width + col
type EdgeId = number; // fixed undirected edge index
interface Clue { cell: CellId; direction: Direction; count: number }
interface Puzzle { height: number; width: number; clues: Clue[] }
interface Solution { black: Uint8Array; edges: Uint8Array }
interface GeneratedPuzzle {
  puzzle: Puzzle;
  solution: Solution;
  seed: string;
  generatorVersion: string;
  configHash: string;
  difficulty: string;
  quality: QualityMetrics;
}
```

使用固定边编号、固定遍历顺序、seeded PRNG 和规范化题面序列化。环路顺时针/逆时针、起点改变不属于不同解。保存完整题面以保证跨版本可重玩；仅凭 seed 的复现要求相同版本、配置和确定性求解预算。

## 3. Generation Pipeline

```mermaid
flowchart TD
  A[Seed & configuration] --> B[Sample clue layout]
  B --> C{Topology and density pass?}
  C -- No --> B
  C -- Yes --> D[Generate valid full solution]
  D --> E{Coverage and fixed-black uniqueness pass?}
  E -- No --> D
  E -- Yes --> F[Build directional clue candidates]
  F --> G[CEGIS direction assignment]
  G --> H{Unique puzzle found?}
  H -- No --> D
  H -- Yes --> I[Human solver & quality evaluation]
  I --> J{Target quality / difficulty?}
  J -- No --> K[Bounded mutation / restart]
  K --> B
  J -- Yes --> M[Final independent validation]
  M --> O[Cache & publish]
```

每个循环均应有预算：布局尝试次数、每布局答案数、CEGIS 轮数、求解冲突/操作数、质量优化步数以及全局超时。任何阶段超过预算都进入重试或返回明确失败状态，而不是无限循环。

模块职责：`LayoutGenerator`、`TopologyFilter`、`ExactSolver`、`ClueAssigner`、`HumanSolver`、`QualityEvaluator`、`Generator`、`PuzzleValidator`。Exact Solver 和 Validator 必须与生成质量约束隔离。

## 4. Clue Layout Generation

### 4.1 Density targets

初始搜索区间（待实验校准，非经验定律）：

| Size | Clues (15–25%) | Black cells (12–20%) |
| --- | ---: | ---: |
| 12×12 | 22–36 | 18–28 |
| 15×15 | 34–56 | 27–45 |
| 18×18 | 49–81 | 39–64 |
| 20×20 | 60–100 | 48–80 |
| 25×25 | 94–156 | 75–125 |

取整方式为区间下限向上、上限向下。并非所有密度组合均可行；全局覆盖率约束会进一步收紧区间，且环路长度必须为偶数。采样时应检查 `N - |C| - |B|` 的范围和奇偶性。

先采样目标线索数量，再使用带权、无放回随机采样选取位置。局部已有线索越多、越靠近高密度边界区域，新增线索的权重越低。允许相邻线索及自然疏密变化，不使用固定棋盘式模板。

### 4.2 Topology Quality Filter

本项目的重要设计：在构造答案之前，移除所有线索格，将剩余格子视为无向图 `G_C`，正交相邻时连边。

**目标：消除仅凭线索位置即可确定的无意义黑格，并防止环路被挤压到小区域。**

三类缺陷：

1. 封闭区域：非线索格与主体不连通；若环路位于主体，孤立区域必须为黑格。区域有相邻普通格时甚至可能直接无解。
2. 死胡同：普通格在 `G_C` 中的度数为 0 或 1，不可能属于任何简单环，因而必为黑格。
3. 单点瓶颈：删除某个普通格后，图分裂为多个连通分量；简单环无法同时穿过割点两侧的不同分量。

默认严格过滤：

- `|V| >= 4`；所有普通格连通（BFS/DFS）。
- 每个普通格的可用邻居数量至少为 2。
- 不存在割点（articulation point），即普通格图点双连通。

其中第三项在图连通、顶点数至少为 4 时已经蕴含最小度数约束；前两项保留用于低成本提前拒绝和错误统计。

使用 Tarjan DFS，记录 `disc[v]` 与 `low[v]`。对非根顶点，若存在 DFS 子节点 `u` 使 `low[u] >= disc[v]`，则 `v` 为割点；DFS 根有至少两个 DFS 子节点时为割点。时间及空间复杂度均为 `O(HW)`。

```python
def topology_ok(C, H, W):
    G = grid_graph_without_clues(C, H, W)
    if len(G.vertices) < 4:
        return False
    if any(G.degree(v) < 2 for v in G.vertices):
        return False
    if not is_connected(G):
        return False
    return not tarjan_articulation_points(G)
```

采样时可以在每次新增线索后调用此函数，失败则撤销放置；达到单次布局采样预算后重新开始。对最终布局再执行一次完整验证。逐步严格检查可能错过某些最终可接受的布局（例如后续移除整个小区域可修复割点），因此也允许批量采样后修复或有限回溯作为备选。

**注意：** 双连通只消除线索图中的上述缺陷，不保证存在满足黑格规则的全盘环路，不保证所有格子可被同一条环覆盖，也不能检测全部双点窄口或由黑格约束引起的强制黑格。不得代替 Exact Solver。若仍有明显小口袋，可选做双顶点分隔检测，对仅由两个普通格连接的低覆盖边缘区域施加软惩罚，而不是一律禁止。

### 4.3 Spatial Density Filter

对所有完全位于盘面内的滑动窗口，以及连续边界区段进行检查。

| Metric | Initial target | Policy |
| --- | --- | --- |
| 2×2 window | ≤2 clues | Hard, configurable |
| 3×3 window | ≤4 clues | Hard, configurable |
| 4×4 window | ≤6 clues | Soft |
| Any 5 consecutive perimeter cells | ≤2 clues | Hard, configurable |
| Each corner 3×3 region | ≤3 clues | Soft |
| Entire perimeter | 20–25% preferred upper band | Soft |
| Entire grid | 15–25% clues | Generation target |

外围一圈按顺时针排列（角格仅计一次），连续 5 格检查允许跨角与首尾环绕。使用二维前缀和或局部增量计数加速窗口统计。软限制不直接拒绝题目，而是形成质量惩罚。硬限制可以在实验阶段调参，不得在运行时悄悄突破当前配置。

不必强制全部窗口具有最低线索密度：某些空旷区域正是长距离环路推理的来源。

## 5. Exact Solver — Mathematical Model

令每个格子的 `c_v` 为已知线索标记，`b_v, l_v` 为黑格与环路格二元变量；每条无向边 `e` 定义二元变量 `x_e`。

### 5.1 Base constraints

$$
c_v+b_v+l_v=1,\qquad \forall v
$$

$$
b_u+b_v\leq 1,\qquad \forall (u,v)\in E
$$

$$
\sum_{e\ni v}x_e=2l_v,\qquad \forall v
$$

$$
\sum_v l_v\geq 4
$$

对每条选定箭头 `(v,d,k)`：

$$
\sum_{u\in Ray(v,d)} b_u=k
$$

线索格对应 `b_v=l_v=0`，可直接消除相关变量和边。射线中的线索格贡献为零，不能把射线截断。基础等式只确保非空的若干闭环，必须进一步保证唯一连通环。

### 5.2 Single-loop connectivity

推荐第一版使用增量 SAT + lazy subtour elimination：

1. 求解基础约束，取得黑格和边的候选模型。
2. 使用 DFS 找出选中边构成的闭环分量。
3. 只有一个分量时，模型是合法答案；多个分量时，增加连通性约束并继续求解。

设 `K` 为发现的一条独立小环，`E_K` 为其选中边。对于每个不在 `K` 内的普通格 `w`，加入以下有效子句（也可分批添加、按需生成）：

$$
\neg l_w\;\lor\!\bigvee_{e\in E_K}\neg x_e
$$

含义：如果仍然完整保留该小环，环外不能再有其他环路格。该约束不会误删“原小环恰好是最终唯一环”的合法解。不要在未固定全部环路格的模型中直接无条件禁止任意观察到的小环，否则可能误删合法的唯一答案。

另一种实现是固定/选择一个活动根，再用 flow connectivity 或带根的可达性模型约束全部环路格连通；可在性能不足时比较。若使用强制全局黑格数量、预选根格等生成专用假设，不得将其带入唯一性验证。

### 5.3 Solver interface and correctness

```ts
type SolveResult =
  | { status: 'SAT'; solution: Solution }
  | { status: 'UNSAT' }
  | { status: 'UNKNOWN'; reason: 'timeout' | 'budget' | 'cancelled' | 'error' };
```

`SAT` 必须表示已经通过单环检查的完整合法模型；`UNSAT` 仅在确证不可满足时返回。资源耗尽均返回 `UNKNOWN`，不得当作无其他解。

使用 undirected edge variables 避免环方向对称导致重复计数。约束编码辅助变量不得参与解的 blocking constraint。

## 6. Generate a Complete Solution

固定 `C`，暂不添加任何箭头等式。在基础模型上添加**仅用于生成**的黑格数量、环路覆盖率目标等。使用 seed 控制 SAT 的分支偏好、变量顺序或随机目标，避免每个布局总是生成几乎相同的答案。必要时尝试若干不同答案；重用布局基础模型及合法的连通性 cuts。

若使用 CP-SAT，随机线性目标可促进多样性；SAT 方案可以采用随机相位偏好、随机假设或完整答案 blocking。不要假定某种随机化会均匀采样所有可行答案。

### 6.1 Loop Coverage Filter

$$
Q_{global}=\frac{|L|}{HW},\qquad Q_{boundary}=\frac{|L\cap\partial V|}{|\partial V|}
$$

$$
Q_{local}(R)=\frac{|L\cap R|}{|R|}
$$

| Metric | Initial target | Policy |
| --- | --- | --- |
| Global coverage | ≥60% | Hard generation constraint |
| Boundary coverage | ≥60% | Soft |
| Every 4×4 window coverage | ≥40% preferred | Soft |

全局硬约束等价于 `|B| <= N - |C| - ceil(0.60*N)`，同时注意环路长度为偶数。对于 4×4 窗口，40% 对应至少 7 个环路格；记录低覆盖窗口数和最差窗口值。还可单独统计四角 3×3 环路覆盖率及边界连续未经过格的最大长度。

全局覆盖率在 `C`、`B` 数量给定后已确定，局部及边缘指标才真正反映空间分布。对于给定答案，不允许通过修改箭头方向来假装修复空间缺陷；需要换答案或换布局。

### 6.2 Fixed-black loop uniqueness precheck

固定全部黑格 `B` 与线索格 `C`，只搜索环路线段是否存在不同于 `S.X` 的合法单环。

- `UNSAT`：当前黑格布局只对应一条合法环，继续。
- `SAT`：同一黑格布局可对应多条环，任何箭头组合都无法消歧，直接换答案或布局。
- `UNKNOWN`：按预算重试或丢弃，不得视为验证通过。

此步骤可以在完整 CEGIS 之前剪除不可辨识答案。但它只验证固定黑格条件下的环路唯一性，不能证明最终题目唯一。

## 7. Directional Clue Selection

### 7.1 Candidate construction

对于答案 `S` 中的每个线索格 `v`，计算所有允许方向的数字：

$$
k_{v,d}=\sum_{u\in Ray(v,d)} b_u^{S}
$$

排除没有普通格的射线（包括直接指向盘面外的方向），因为其 `0` 不传递任何信息。该限制仅用于候选生成。若某个线索格无任何候选方向，拒绝布局。

可通过行列黑格前缀和一次性计算所有候选数字；每个格子最多四种候选方向，最终恰好选一种。

### 7.2 Information heuristic

对长度为 `m` 的连续普通格射线，在只考虑黑格不相邻时，恰有 `k` 个黑格的排列数为：

$$
A(m,k)=\binom{m-k+1}{k},\qquad I(m,k)=\log_2\frac{\sum_j A(m,j)}{A(m,k)}
$$

若射线中存在其他线索格，使用动态规划，按实际位置处理不可涂黑格；不能删除线索格后把原本不相邻的两侧当作相邻。可用状态 `(index, previousBlack, blackCount)` 计算排列数。

该信息增益只是局部启发式，不代表实际难度。初始方向选择应混合强、中、弱线索，避免大量 `0` 和极限排列导致机械式涂黑。默认 `0` 线索占比尽量不超过 35%，作为软目标。

## 8. CEGIS — Counterexample-Guided Inductive Synthesis

### 8.1 Exact uniqueness test

给定题面 `P` 和已知合法答案 `S`，Exact Solver 仅使用标准规则及题面线索，添加完整答案的 blocking clause：

$$
\bigvee_v(b_v\ne b_v^S)\;\lor\;\bigvee_e(x_e\ne x_e^S)
$$

- 找到不同合法模型 `S'`：`SAT`，说明不唯一。
- 证明不存在不同模型：`UNSAT`，说明在 `S` 已验证合法的前提下，题面恰有一个解。
- `UNKNOWN`：不得发布。

不得限制反例的黑格数量、环路覆盖率、拓扑质量、难度或生成时的随机偏好。玩家可以使用任何满足标准规则的解。

### 8.2 Master problem

对每个候选 `(v,d)` 定义布尔选择变量 `y[v,d]`。每个线索格恰好选一个方向：

$$
\sum_{d\in D_v}y_{v,d}=1
$$

对反例 `S'`，定义能够区分它与目标答案的候选集合：

$$
D(S')=\{(v,d)\mid k_{v,d}\ne\sum_{u\in Ray(v,d)}b_u^{S'}\}
$$

将以下约束加入 Master Solver：

$$
\bigvee_{(v,d)\in D(S')}y_{v,d}
$$

每发现一个反例，累积一个排除子句。重新选择箭头方向时必须满足此前全部反例子句，避免来回震荡。若 `D(S')` 为空，或累积的 Master Problem 被证明 UNSAT，则该固定布局与目标答案下不存在可行的方向组合；需要更换答案或布局。

### 8.3 Implementation pseudocode

```python
def assign_clues_cegis(layout, S, config, rng):
    candidates = build_candidates(layout, S, config)
    if any(not choices for choices in candidates.by_cell):
        return FAIL('empty_candidate_set')
    master = build_direction_master(candidates)
    exact = build_base_exact_solver(layout)  # standard rules only
    exact.block_solution(S)
    exact.prepare_guarded_clue_constraints(candidates)

    for _ in range(config.max_refinements):
        chosen = master.solve(preferences=direction_preferences(rng))
        if chosen.status != 'SAT':
            return FAIL(chosen.status)
        P = puzzle_from(chosen, layout)
        result = exact.solve(assumptions=clue_selectors(chosen))
        if result.status == 'UNSAT':
            return P
        if result.status != 'SAT':
            return FAIL(result.status)
        distinguishing = candidates_excluding(result.solution, candidates)
        if not distinguishing:
            return FAIL('indistinguishable_alternative')
        master.add_at_least_one(distinguishing)
    return FAIL('refinement_budget')
```

对于增量 SAT，每个候选的数字约束通过 selector/activation literal 控制；每次仅激活本轮所选线索，并禁用其他候选的 selector。不可直接把每轮箭头等式永久叠加到 Exact Solver，否则会产生虚假的唯一性证明。连通性 cuts 因对所有题面合法，可在同一布局中复用。

可选提前检查：同时激活所有候选方向（仅用于必要条件测试），并阻塞 `S`。若仍有合法反例，则没有任何单方向组合可以区分它；若 UNSAT，并不保证每格只选一个方向后仍能唯一。若该预检耗时大于收益，可禁用。

## 9. Human Solver & Difficulty

Human Solver 只使用题面和当前已知状态，禁止读取预设答案以完成推理。状态包含格子 `unknown / black / white / clue` 和边 `unknown / on / off`。每条推理返回结构化 `Deduction`：规则名、涉及的线索及格子、结论、解释、等级，便于测试与提示。

推荐按等级从低到高反复传播，直到无进展、矛盾或完成。仅在更简单的规则均不可用时进入高阶规则。

| Level | Techniques |
| --- | --- |
| 1 | 零线索；黑格邻居非黑；线索格/黑格禁止连线；白格度数为 2；已有两条边则排除其余边 |
| 2 | 剩余黑格数量；最大可放置黑格数与极限排列；普通格无法达到度数 2 则为黑；禁止必经格仍在外部时提前封环 |
| 3 | 同向嵌套射线差分；射线合法排列 DP/枚举后提取公共状态；多线索联动 |
| 4 | 区域边界穿越次数为偶数；可达性及割点推理；二分图黑白棋盘染色下环路两色数量相等 |
| 5 | 有界局部反证：假设某格或某边状态，传播指定规则后出现矛盾，则推出相反状态 |

推理规则必须 sound：例如不允许把所有外部未知格都默认成必经白格以排除闭环；对于射线差分，必须先验证射线集合包含关系或正确的集合代数；反证超时不构成矛盾。

难度初始定义：Easy 只需 Lv.1–2；Normal 允许 Lv.3；Hard 需要 Lv.3–4；Expert 可使用有界 Lv.5。使用最高实际规则等级、各级推理步数、初始可推理位置数、推理链长度、反证深度与卡顿程度共同校准；各等级阈值必须通过实际题库/试玩确定。

Exact Solver 已验证唯一但 Human Solver 卡住时，题目标记为 `unrated`，不应被冒充为某个已评定难度；默认正式难度模式丢弃或继续优化。MVP 阶段可明确提供未评级的唯一解题目。

## 10. Quality Evaluation & Mutation

### 10.1 Hard constraints vs. soft scoring

硬要求：标准规则、唯一解、当前配置的拓扑/密度/全局覆盖率要求；正式难度模式还需通过 Human Solver。软指标：

- 线索比例、零线索比例、方向多样性（不要求四方向均匀）。
- 窗口密度超标量、边缘线索聚集程度。
- 边缘及局部环路覆盖率；低覆盖角落；过长的连续未经过边界区段。
- 环路线段的规律性（例如过多等长连续蛇形条带），作为低权重可选指标。
- 人类推理过程的自然性及目标难度偏差。
- 可选：信息冗余评估。同一格暂时保留为不可经过的无信息障碍，仅在内部模型中停用箭头约束，测试是否仍唯一；这只衡量该箭头的数字信息贡献，不代表能够直接删除线索格。

可将各项惩罚归一化至 `[0,1]` 后计算 `Q = 1 - weightedMean(penalties)`，初期不需要设定复杂的权重。建议保存各分项，避免单一分数掩盖生成缺陷。

### 10.2 Mutation operators

- 修改箭头方向：同一 `C,S` 下可复用候选、反例约束、Exact Solver。
- 移动、增加、移除或交换线索格：必须重新执行拓扑检查、构造或修复合法答案、重算全部受影响射线、重新验证唯一性；旧反例不可直接跨布局复用。
- 重采样黑格/环路：固定布局下产生新答案，重新计算候选及 CEGIS Master；先进行固定黑格的环路唯一性检查。

与普通数独不同，删除线索格会使它重新参与黑格/环路规则，因此不能简单地以删除线索作为信息减量操作。

先实现有限次随机局部搜索，保留目前得分最高的已验证题目。模拟退火可作为后续扩展：候选须通过全部硬约束和唯一性后才能进入可发布候选集合；允许软分数暂时下降以跳出局部最优。优化预算用尽后，只有满足最终难度和质量门槛的题目才可输出。

## 11. End-to-End Pseudocode

```python
def generate_yajilin(H, W, difficulty, seed, config):
    rng = SeededRandom(seed)
    for _ in bounded_layout_attempts(config):
        C = sample_clue_layout(H, W, rng, config)
        if C is None or not topology_ok(C, H, W):
            continue
        if not density_hard_ok(C, config):
            continue

        for _ in bounded_solution_attempts(config):
            S = generate_valid_solution(C, rng, config)
            if S is None or not coverage_hard_ok(S, C, config):
                continue
            if fixed_black_alternative(C, S).status != 'UNSAT':
                continue
            P = assign_clues_cegis(C, S, config, rng)
            if is_failure(P):
                continue

            # Returns a consistent puzzle/solution pair; may retain the original.
            P, S = optimize_bounded(P, S, difficulty, rng, config)
            if not generation_hard_checks(P, S, config):
                continue
            if not validate_standard_rules(P, S):
                continue
            if find_alternative_fresh(P, S).status != 'UNSAT':
                continue
            human = human_solve(P)
            if not matches_difficulty_or_unrated_mode(human, difficulty, config):
                continue
            return package_result(P, S, human, seed, config)
    return FAIL('generation_budget_exceeded')
```

`find_alternative_fresh` 使用全新的标准规则模型以减少增量 selector 污染风险。独立的 `validate_standard_rules` 应是简单的确定性检查器，不复用 SAT 编码来验证答案合法性；开发测试阶段可使用第二种求解实现对唯一性进行交叉核验。

## 12. Browser Architecture

```text
Main Thread (TypeScript UI)
  ├─ Puzzle state, rendering, interaction, history
  ├─ Generation requests, cancellation, progress
  └─ Worker messaging
       ├─ LayoutGenerator / TopologyFilter
       ├─ ExactSolver adapter (SAT / WebAssembly)
       ├─ ClueAssigner (CEGIS)
       ├─ HumanSolver / QualityEvaluator
       └─ Validator
IndexedDB: verified puzzle cache, settings, game history
```

优先 TypeScript 实现布局、Tarjan、射线枚举/DP、质量评分与 Human Solver。Exact Solver 通过适配器对接支持增量求解、assumptions 和资源限制的 SAT engine；具体 WASM 库尚未选定，应先验证浏览器兼容性、许可、内存、取消能力与性能，不要求绑定某个未测试的依赖。也可在开发阶段用 Python/CP-SAT 做离线原型和交叉验证，再移植至浏览器。

生成与求解放在 Web Worker 中；支持取消（必要时终止并重建 Worker），避免冻结 UI。可在玩家解题时按配置小批量预生成下一道题，缓存上限可控，暂停或隐藏页面时可停止预生成。缓存仅保存已完成验证的题目，按尺寸/难度/版本分类。支持 GitHub Pages 等静态部署，本地生成无需网络 API。

提示系统复用 `HumanSolver.nextDeduction`：先高亮相关区域，再解释推理，最后按用户选择应用结论。错误检测优先报告规则矛盾，不应默认暴露预设答案。若玩家已有标记导致冲突，提示系统应返回冲突而非硬给下一步。

## 13. Testing & Benchmarks

### 13.1 Correctness tests

- 射线跨越其他线索格、箭头指向边界、零线索、黑格相邻/对角相邻。
- 独立小环、多个环、空环、线索格被经过、未覆盖普通格、分叉及非法边。
- 角落孤立格、边缘死胡同、割点、正常双连通布局、双点窄口（不应被误判为割点）。
- 多环候选的 lazy cuts 不误删只有原小环、外部全为黑格的合法模型（可使用满足规则的小型合成样例）。
- 固定黑格但有多条无向环的反例；不同黑格的多解题面；环路反向/换起点不算新解。
- CEGIS 多轮反例累积；切换 selector 后旧箭头不再生效；不可辨识反例；Master UNSAT。
- 求解超时、取消和预算耗尽不会被标记成唯一。
- Human Solver 的每条推理使用已知解或小盘面穷举验证 soundness；提示不依赖预设答案。
- 小盘面可用于单元测试；生产生成器只提供不小于 12×12 的尺寸。

### 13.2 Benchmark protocol

先对 12×12 的至少 100 个预先确定的 seed 测试。记录全部 seed（含失败），再用相同 seed 集比较过滤器的消融实验。若使用真实时间预算，记录设备、浏览器、求解器版本、配置和是否冷启动；不把跨机器耗时差异误认为随机性差异。

| Metric | Description |
| --- | --- |
| Success rate | 发布合格题目的 seed 比例 |
| Generation latency | p50/p90/p95/max；失败与超时另报 |
| Stage rejection rate | 布局、拓扑、覆盖、固定黑格多环、CEGIS、人类求解等 |
| Exact solver effort | 求解调用次数、冲突/操作数、连通性 cut 数 |
| CEGIS iterations | 反例轮数、Master UNSAT、不可辨识比例 |
| Puzzle density | 线索/黑格比例、0 线索比例、局部窗口密度 |
| Spatial coverage | 全局、边缘、最差局部覆盖率及低覆盖窗口数 |
| Human difficulty | 各级技巧数量、完成率、卡住比例 |
| Diversity | 规范化题面 hash、旋转/镜像重复比例（可选） |
| Runtime health | Worker 内存、取消响应、UI 是否阻塞、缓存命中率 |

消融配置建议：A 原生成流程；B + Tarjan 严格拓扑；C + 局部密度；D + 环路覆盖；E + Human Solver/质量优化。分别衡量收益与成功率损失。不要只统计最终成功样本，也不要为提高成功率跳过唯一性验证。

可将 12×12 同机缓存命中时的 New Puzzle 体验设为即时目标；冷启动生成的合理秒数、成功率和大盘面可用性必须在实际测量后制定，不预先承诺。

## 14. Implementation Roadmap

1. **Correctness first:** 标准规则检查器、数据结构、基础 Exact Solver、单环约束、唯一性验证；用小盘面和外部测试题核对。
2. **12×12 MVP:** 线索布局、Tarjan、密度过滤、完整答案生成、固定黑格检查、CEGIS；批量 100 seeds，找出主要失败阶段。可先提供 Unrated 题目。
3. **Spatial quality:** 覆盖率、角落/边界指标、消融测试、配置调参；需要时加入双点窄口惩罚。
4. **Human logic:** 基础规则和射线推理、结构化提示、难度评估，使用真实试玩反馈校准。
5. **Optimization:** 增量 SAT、缓存、局部 mutation、Worker 取消、题目多样性。
6. **Scale:** 15×15、18×18、20×20 分别建立基准；25×25 仅在实际性能可接受时正式开放。

## 15. References & Limitations

- [Nikoli — Yajilin rules](https://www.nikoli.co.jp/en/puzzles/yajilin/): 标准规则。
- [pzpr / PZPlus — Yajilin](https://pzplus.tck.mn/rules.html?yajilin): 原项目规则参考入口。
- [Yajilin Solver in Copris](https://cspsat.gitlab.io/copris-puzzles/yajilin/index.html): 已有约束求解、增量环检查与唯一性检测的参考实现（网页标注 BSD 3-Clause）。本文使用无向边及条件 subtour cuts，不直接复制其源码。
- [Puzzle Loop](https://cn.puzzle-loop.com): Player 交互功能参考，不是 Yajilin 生成算法来源。

本文提出的 CEGIS 方向选择、空间质量过滤及参数组合尚未进行运行验证；可行性是基于约束模型与图论性质，而非实测生成成功率。严格双连通与窗口限制可能排除有趣且合法的布局；应通过消融实验决定是否放宽。所有阈值均为初始可配置建议，不是 Yajilin 数学规则。最终唯一性与规则正确性是不可放宽的发布条件。
