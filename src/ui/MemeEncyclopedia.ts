import type { BossConfig, BossId, RootConfig, RootId } from '@/types/game';

export type MemeCategory = 'all' | 'laowu' | 'hachimi' | 'maodie' | 'global';

export interface MemeEncyclopediaEntry {
  id: string;
  name: string;
  category: Exclude<MemeCategory, 'all'>;
  categoryLabel: string;
  badge: string;
  origin: string;
  catchphrase: string;
  mechanic: string;
}

export const MEME_CATEGORY_TABS: ReadonlyArray<{ id: MemeCategory; label: string }> = [
  { id: 'all', label: '全部词条' },
  { id: 'laowu', label: '老吴应激系' },
  { id: 'hachimi', label: '哈基米屎山代码' },
  { id: 'maodie', label: '圆头耄耋与圆哈镇' },
  { id: 'global', label: '全球猫Meme群星' },
];

export const MEME_ENCYCLOPEDIA_ENTRIES: ReadonlyArray<MemeEncyclopediaEntry> = [
  // 1. 老吴与应激战神系
  {
    id: 'laowu_howl',
    name: '老吴 / 洗澡喊老吴',
    category: 'laowu',
    categoryLabel: '老吴应激系',
    badge: '战吼',
    origin: '猫咪抗拒洗澡或隔纱窗对峙时发出凄厉拉长的“嗷呜～”，空耳极似狂喊“老吴——！”，成为跨物种应激战吼。',
    catchphrase: '「老吴——！」「NO——！别给我洗澡啊！」',
    mechanic: '主角重击战吼；第三回 Boss「棘背道祖·老吴」二阶段遇到花洒水柱会触发凄厉惨叫暴走，引其入水柱可打断大破防。',
  },
  {
    id: 'laowu_slam',
    name: '老吴撼地掌（旱地掌）',
    category: 'laowu',
    categoryLabel: '老吴应激系',
    badge: '重击',
    origin: '源自路边狸花猫与美洲狮护崽时的“零帧起手前冲急刹+双爪狠拍地面+瞪眼哈气”，主打气势拉满、伤害看缘分。',
    catchphrase: '「零帧起手！」「气势不能输！」',
    mechanic: '主角 K / 右键核心重击：短冲急刹双爪拍地，打出高削韧扇形震荡波，专破 Boss 读条、口香糖回血与头顶纸箱遮挡。',
  },
  {
    id: 'spinosaurus_arch',
    name: '棘背龙形态（弓背炸毛）',
    category: 'laowu',
    categoryLabel: '老吴应激系',
    badge: '霸体',
    origin: '猫咪极度应激或干架前背部极端拱起、背毛根根竖立，侧面剪影宛如侏罗纪棘背龙。',
    catchphrase: '「切换棘背龙形态！」「横向膨胀！」',
    mechanic: '3D 骨架脊椎拉满并燃起赤金背刺烈焰，代表 Boss 霸体或高危横冲状态；收集「耳听吴」后重击亦可获棘背霸体。',
  },
  {
    id: 'haqi_formula',
    name: '哈气 / 哈气第一公式',
    category: 'laowu',
    categoryLabel: '老吴应激系',
    badge: '神通',
    origin: '猫咪最原始的威慑嘶鸣“嘶哈——！”，与弓背飞机耳合称《基米屎山代码学》第一公式。',
    catchphrase: '「哈——！」「你这个级别的基米，还无权哈我！」',
    mechanic: '主角 Q 技能消耗 50 哈气值：近距发射清弹击退的锥形哈气波，中远距化作自动吸附飞扑直贴 Boss 脸上打断读条。',
  },
  {
    id: 'airplane_ears',
    name: '飞机耳',
    category: 'laowu',
    categoryLabel: '老吴应激系',
    badge: '预警',
    origin: '双耳彻底向两侧后压贴平，正面宛如圆头或后掠机翼，乃猫界最高等级起飞暴走信号。',
    catchphrase: '「飞机耳已展开，准备起飞！」',
    mechanic: '所有猫类 Boss 发动蓄力突袭、拍地或大招前的统一 3D 骨架预警姿势，看见双耳贴平请立即准备液体滑步或纸箱弹反！',
  },

  // 2. 幽默哈基米屎山代码系
  {
    id: 'spaghetti_code',
    name: '哈基米屎山代码 / 特性',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '世界观',
    origin: '“哈基米的代码师应该给建模师磕一个”——外表软萌无敌，底层逻辑却是一团随时报错但能硬跑的远古单线程代码。',
    catchphrase: '「这不是 Bug，是祖传特性！」「底层代码冲突中…」',
    mechanic: '驱动全作荒诞物理法则的世界观基石，战斗右上角实时滚动「基米底层代码日志」播报每一次抽象触发。',
  },
  {
    id: 'cat_auto_adhesion',
    name: '自动吸附（猫-猫磁吸）',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '核心物理',
    origin: '两只猫狭路相逢或猫咪路过人手时，像装了强磁铁一般不由自主贴近缠斗、怎么甩都甩不掉。',
    catchphrase: '「自动吸附忘关了！」「物理磁吸已锁定！」',
    mechanic: '强制核心物理：交战距离内两猫持续互相磁吸拉扯，出招与飞扑自动吸附贴脸；仅液体滑步闪避瞬间可短暂挣脱。',
  },
  {
    id: 'wang_bu_jian_wang',
    name: '王不见王（强制斜角锁头）',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '核心镜头',
    origin: '两只气场拉满的猫正面遭遇，绝不低头移开视线，必歪着头互相死盯横向画圈对峙，实拍手机镜头往往也跟着歪斜。',
    catchphrase: '「王不见王！谁先眨眼谁是狗！」',
    mechanic: '战斗中永久强制锁定 Boss（不可解锁），镜头恒定保持 ±6°~±12° 歪斜 Dutch Angle，近距对峙附加侧向绕圈张力。',
  },
  {
    id: 'truck_auto_adhesion',
    name: '自动吸附（大卡车 / 百吨王大运重卡）',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '绝命灾厄',
    origin: '萌系哈基米与国道“大卡车 / 百吨王 / 大运重卡”的黑色幽默缝合：面对钢铁巨兽，弱小猫咪仿佛自带磁铁直往车头车轮吸去。',
    catchphrase: '「撞大运咯！」「我以为是减速带！」「跟我的全险半挂说去吧！」',
    mechanic: '场上有大卡车/重卡时展开强力血红磁吸黑洞，把天命咪拉向车头！须垂直横滑、躲博古架掩体或用幽闭纸箱极限弹反。',
  },
  {
    id: 'chewing_gum',
    name: '嚼口香糖回血',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '续航',
    origin: '猫咪紧张对线时嘴巴莫名空嚼咂嘴，被全网二创为“边挨揍边淡定嚼口香糖回血，松弛感拉满”。',
    catchphrase: '「嚼口香糖中…HP+」「面对屎山依然松弛」',
    mechanic: '主角 E 键消耗口香糖淡定吹泡泡回血 38%；Boss 老吴亦会在残血时原地坐下嚼口香糖狂回血，务必冲上去打断！',
  },
  {
    id: 'claustro_invincible',
    name: '幽闭牛逼症（头顶有盖无敌）',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '无敌弹反',
    origin: '只要钻进纸箱、笼子或头顶有任何遮挡物，猫咪底层代码即判定为“绝对安全堡垒”，瞬间开启无敌狂妄哈气模式。',
    catchphrase: '「头顶有盖，老子无敌！」「幽闭牛逼症发作！」',
    mechanic: '主角 R 键瞬扣快递纸箱获 1.4 秒无敌+受击反震弹反；Boss 老吴钻入亭棚纸箱也会无敌，需先用撼地掌砸烂其遮挡物！',
  },
  {
    id: 'air_cat_paw',
    name: '空气猫拳 / 乱抓',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '轻连招',
    origin: '猫界霍元甲，对着空气或对手疯狂高速挥舞双前爪，主打残影拉满、气势压倒一切。',
    catchphrase: '「木大木大木大！」「空气猫拳！」',
    mechanic: '主角 J / 左键 4 段极速爪击连招，攻速迅猛、高效积攒哈气值，配合「眼看哈」根器连击可越打体型越膨胀。',
  },
  {
    id: 'liquid_cat',
    name: '液体猫（无锁骨物理态）',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '闪避',
    origin: '猫咪没有锁骨，身体能如液态流质般丝滑穿过一切门缝、花盆与攻击判定。',
    catchphrase: '「物理状态：液态」「丝滑过招！」',
    mechanic: '主角 Space / Shift 闪避「液体滑步」：模型压扁拉长获得无敌帧，并短暂免疫一切猫猫/大卡车自动吸附。',
  },
  {
    id: 'parkour_3am',
    name: '凌晨三点跑酷',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '完美闪避',
    origin: '白天装死睡觉，一到凌晨三点整突然开启时速八十迈满屋飞檐走壁、精准踩脸的神秘被动。',
    catchphrase: '「03:00 跑酷模式启动！」',
    mechanic: '极限时机触发完美液体滑步后激活 2.5 秒「凌晨三点跑酷」增幅：移速飙升且下一次攻击必定暴击！',
  },
  {
    id: 'void_lockon',
    name: '虚空索敌 & 埋屎代码',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '迷惑行为',
    origin: '对着空无一物的墙角突然炸毛冲刺，或上完厕所疯狂刨地板却压根没埋住——经典单线程代码错乱。',
    catchphrase: '「墙角有脏东西！」「这屎山埋不明白了！」',
    mechanic: '第二回 Boss 新鲜哥的标志绝学：二阶段引发 360° 埋屎猫砂风暴，并锁定墙角折线闪现后突然自动吸附背刺！',
  },
  {
    id: 'hachimi_music',
    name: '哈基米金曲（曼波 / 南北绿豆）',
    category: 'hachimi',
    categoryLabel: '哈基米屎山代码',
    badge: '奥义',
    origin: '由“蜂蜜”空耳衍生出的全网洗脑音游宇宙与鬼畜咒语“哈基米南北绿豆，阿西噶哈呀库奶龙，曼波！”。',
    catchphrase: '「哈基米～南北绿豆！」「阿西噶！」「曼波！」',
    mechanic: '贯穿全作程序化合成 BGM 与终极奥义 F 键「南北绿豆曼波阵」，集齐六根或在终局对决时可引爆满屏金色哈气！',
  },

  // 3. 圆头耄耋与圆哈镇世界观系
  {
    id: 'yuantou_maodie',
    name: '圆头耄耋（哈气祖师爷）',
    category: 'maodie',
    categoryLabel: '圆头耄耋与圆哈镇',
    badge: '传说先贤',
    origin: '白手套院中传奇流浪橘白公猫。因偷吃猫粮窜上博古架，飞机耳圆头哈气硬刚数小时封神“史上最强战猫”，离世后全网赛博飞升。',
    catchphrase: '「按理来说，你这个级别的基米还无权哈我。」',
    mechanic: '开场剧情中力战百吨王大运飞升、六根散落六界；第六回 Phase 1 作为终极试炼残影亲临博古架考验天命咪！',
  },
  {
    id: 'bogujia_yard',
    name: '白手套院子 & 博古架',
    category: 'maodie',
    categoryLabel: '圆头耄耋与圆哈镇',
    badge: '圣地舞台',
    origin: '圆头耄耋一战成名的历史圣地：中式乡村小院、高耸木质博古架、散落猫粮盆与墙外漆黑绝命国道。',
    catchphrase: '「博古架上分高低，绝命国道战大运。」',
    mechanic: '第六回终极竞技场：博古架可阻断大运磁吸，二阶段红砖院墙会被百吨王大运重卡直接撞塌，院落与国道合二为一！',
  },
  {
    id: 'wangcai_yuanha',
    name: '马犬旺财 & 圆哈镇',
    category: 'maodie',
    categoryLabel: '圆头耄耋与圆哈镇',
    badge: '世界枢纽',
    origin: '见证无数抽象名场面的忠实吃瓜大马犬「旺财」，以及流浪动物大逃杀宇宙中心「圆哈镇」。',
    catchphrase: '「旺财都看傻了！」「欢迎来到圆哈镇，哈气永不落幕。」',
    mechanic: '圆哈镇作为选关大厅连接六大猫域；开场剧情与第六回院门外均有旺财围观打 Call 与实时吐槽弹幕。',
  },

  // 4. 全球顶流猫Meme明星系
  {
    id: 'happy_cat',
    name: 'Happy 巨化咪',
    category: 'global',
    categoryLabel: '全球猫Meme群星',
    badge: '第一回 Boss',
    origin: '伴随洗脑曲《My Happy Song》直立双足狂喜蹦跳的灰白小猫，二创中越跳越魔性膨胀。',
    catchphrase: '「Happy! Happy! Happy!」「脑子不太好但很开心！」',
    mechanic: '第一回 Boss：每次站立蹦跳落地体型永久膨胀一档（1.0x→2.8x），冲击波铺满全场！须在起跳摇摆期用撼地掌拍地给它放气！',
  },
  {
    id: 'fresh_bro',
    name: '挑食判官·新鲜哥',
    category: 'global',
    categoryLabel: '全球猫Meme群星',
    badge: '第二回 Boss',
    origin: '只吃刚倒出来的新鲜猫粮、对隔夜陈粮投以世界级鄙视眼神的流浪橘猫，常联动“听泉鉴宝”开门梗。',
    catchphrase: '「只吃新鲜的！」「东西是老的，开门！」',
    mechanic: '第二回 Boss：抢吃新鲜粮会回血暴走；若把过期陈粮拍向它，会立刻触发 3 秒「听泉嫌弃凝视」大破防！',
  },
  {
    id: 'banana_evil_silver',
    name: '香蕉哭泣魔 & 邪恶银渐层',
    category: 'global',
    categoryLabel: '全球猫Meme群星',
    badge: '第四回 Boss',
    origin: '套在香蕉皮里委屈爆哭的打工人化身「香蕉猫」，配上眼神阴险、疯狂画大饼的腹黑军师「邪恶银渐层」。',
    catchphrase: '「呜呜呜呜～」「桀桀桀，再加会儿班嘛～」',
    mechanic: '第四回双人 Boss：香蕉猫制造泪海减速与香蕉皮陷阱，邪恶银渐层远程偷袭；引诱邪恶银渐层踩中香蕉皮可双双滑倒破防！',
  },
  {
    id: 'oiia_cat',
    name: 'OIIA 旋转猫（以太尔 Ethel）',
    category: 'global',
    categoryLabel: '全球猫Meme群星',
    badge: '第五回 Boss',
    origin: '原型为双目失明、兴奋时爱原地转圈的救援虎斑猫 Ethel，被剪辑成 360° 极速旋转配 Psytrance 电音“O-I-I-A”火遍全球。',
    catchphrase: '「O-I-I-A-O-I-I-A!!」「I wake up...」',
    mechanic: '第五回 Boss：平时静如贴图，一听动静立刻超频狂转！在霓虹音响柱前哈气诱敌再滑步闪开，即可让它一头撞晕停转！',
  },
  {
    id: 'cameo_cats',
    name: 'Huh猫 / Pop猫 / Bongo猫 / Maxwell',
    category: 'global',
    categoryLabel: '全球猫Meme群星',
    badge: '客串天团',
    origin: '国际猫 Meme 殿堂级配角群：懵逼问号 Huh 猫、张嘴啵啵 Pop 猫、狂敲邦戈鼓 Bongo 猫与 3D 旋转诺利猫 Maxwell。',
    catchphrase: '「Huh?」「Pop! Pop!」「咚咚咚！」',
    mechanic: '空开纸箱无敌结束时弹出「Huh?」彩蛋贴纸，高连击弹出「Pop!」彩蛋，并常驻各大竞技场与图鉴互动中！',
  },
];

export const ROOT_METADATA: ReadonlyArray<RootConfig> = [
  {
    id: 'eye_happy',
    name: '眼看哈',
    senseTitle: '一曰眼看哈 · 欢喜膨胀之根',
    bossId: 'happy_cat',
    description: '取自无极乐·Happy巨化咪，化单纯狂喜为物理膨胀之力。',
    passiveSummary: '连击渐进膨胀至 1.25x，空气猫拳范围 +25%，第 4 段附带彩虹音符小爆炸。',
    color: '#ffd75e',
  },
  {
    id: 'nose_fresh',
    name: '鼻嗅鲜',
    senseTitle: '二曰鼻嗅鲜 · 鉴粮挑食之根',
    bossId: 'fresh_bro',
    description: '取自挑食判官·新鲜哥，只认现开鲜粮的极致味觉修为。',
    passiveSummary: '嚼口香糖回血提速 35% 且额外 +10% 奶量，定时掉落新鲜猫粮触发干饭狂暴。',
    color: '#76e89b',
  },
  {
    id: 'ear_laowu',
    name: '耳听吴',
    senseTitle: '三曰耳听吴 · 棘背撼地之根',
    bossId: 'lao_wu',
    description: '取自棘背道祖·老吴，悟透哈气第一公式与幽闭牛逼症真谛。',
    passiveSummary: '老吴撼地掌升级双段震波并带棘背霸体；幽闭纸箱/遮挡下首击伤害翻倍！',
    color: '#ff6b35',
  },
  {
    id: 'tongue_banana',
    name: '舌尝蕉',
    senseTitle: '四曰舌尝蕉 · 委屈打滑之根',
    bossId: 'banana_silver',
    description: '取自破防泪海·香蕉哭泣魔，将打工人委屈化作全场打滑神技。',
    passiveSummary: '液体滑步在原地遗留「委屈香蕉皮」，Boss 甚至百吨王踩中都会打滑破防！',
    color: '#f4d33c',
  },
  {
    id: 'body_oiia',
    name: '身本旋',
    senseTitle: '五曰身本旋 · 超频陀螺之根',
    bossId: 'oiia_cat',
    description: '取自超频陀螺·OIIA旋转猫，以每秒十圈之势弹开世间弹幕。',
    passiveSummary: 'Q 哈气波附带 360° OIIA 高速旋转反弹护盾，闪避附加微弱虚空索敌反击。',
    color: '#7ef7ff',
  },
  {
    id: 'mind_truck',
    name: '意吸运',
    senseTitle: '六曰意吸运 · 破劫大运之根',
    bossId: 'maodie_truck',
    description: '取自圆头耄耋与百吨王大运终极一战，彻底重写哈基米底层代码！',
    passiveSummary: '免疫大卡车自动吸附减益，永久解锁 F 键终极奥义「南北绿豆·天命曼波阵」！',
    color: '#ff4757',
  },
];

export const CHAPTER_NUMERALS: Record<BossId, string> = {
  happy_cat: '第一回',
  fresh_bro: '第二回',
  lao_wu: '第三回',
  banana_silver: '第四回',
  oiia_cat: '第五回',
  maodie_truck: '第六回',
};

export const BOSS_ORDER: ReadonlyArray<BossId> = [
  'happy_cat',
  'fresh_bro',
  'lao_wu',
  'banana_silver',
  'oiia_cat',
  'maodie_truck',
];

export const FALLBACK_BOSS_CATALOG: ReadonlyArray<BossConfig> = [
  {
    id: 'happy_cat',
    name: '无极乐 · Happy巨化咪',
    title: '第一回 欢喜乐土',
    subtitle: '蹦跳越欢，其身越巨',
    rootReward: 'eye_happy',
    maxHp: 600,
    phase2Threshold: 0.5,
    baseSpeed: 5.5,
    radius: 1.1,
    arena: {
      id: 'happy_disco',
      name: '欢喜迪斯科广场',
      radius: 15,
      shape: 'circle',
      floorColor: 0x26201b,
      accentColor: 0xffd75e,
      fogColor: 0x140f18,
      fogDensity: 0.016,
      ambientColor: 0xffe4c4,
      skyColor: 0x140f18,
      overheadCovers: [],
      truckLanes: [],
    },
    introLines: ['Happy! Happy! Happy——！只要跳得够开心，全都能一屁股坐扁！'],
    danmakuPool: ['Happy猫站起来了！', '快用老吴撼地掌给它放气！', '脑子不太好但很开心'],
    lore: '吞噬「眼看哈」根器的欢喜巨兽，每次站立蹦跳落地都会永久膨胀变大，冲击波越扩越广。',
    memeTags: ['Happy猫', '直立巨化', '音符冲击波'],
    primaryColor: 0xc2b8aa,
    accentColor: 0xffd75e,
  },
  {
    id: 'fresh_bro',
    name: '挑食判官 · 新鲜哥',
    title: '第二回 深夜猫粮摊',
    subtitle: '陈粮岂配入本座之口',
    rootReward: 'nose_fresh',
    maxHp: 640,
    phase2Threshold: 0.5,
    baseSpeed: 5.6,
    radius: 1.05,
    arena: {
      id: 'fresh_stall',
      name: '深夜猫粮大排档',
      radius: 15,
      shape: 'circle',
      floorColor: 0x2b1f18,
      accentColor: 0x76e89b,
      fogColor: 0x16110d,
      fogDensity: 0.018,
      ambientColor: 0xffd8a8,
      skyColor: 0x16110d,
      overheadCovers: [],
      truckLanes: [],
    },
    introLines: ['这猫粮倒出来超过三分钟了！东西是老的，开门！'],
    danmakuPool: ['只吃新鲜的！', '快把过期陈粮拍给它！', '虚空索敌启动！'],
    lore: '执掌「鼻嗅鲜」根器的极品挑食橘猫，吃新鲜粮会回血狂暴，碰到陈粮则触发听泉嫌弃大破防。',
    memeTags: ['新鲜哥', '听泉鉴粮', '埋屎风暴', '虚空索敌'],
    primaryColor: 0xe39b48,
    accentColor: 0x76e89b,
  },
  {
    id: 'lao_wu',
    name: '棘背道祖 · 老吴',
    title: '第三回 幽闭纱窗观',
    subtitle: '头顶有盖即无敌，口嚼香糖自回春',
    rootReward: 'ear_laowu',
    maxHp: 780,
    phase2Threshold: 0.5,
    baseSpeed: 5.8,
    radius: 1.15,
    arena: {
      id: 'laowu_temple',
      name: '古宅幽闭纱窗观',
      radius: 15,
      shape: 'circle',
      floorColor: 0x241e1a,
      accentColor: 0xff6b35,
      fogColor: 0x120e0c,
      fogDensity: 0.018,
      ambientColor: 0xffe4c4,
      skyColor: 0x120e0c,
      overheadCovers: [],
      truckLanes: [],
    },
    introLines: ['老吴——！头顶有盖，老子无敌！绝不洗澡！'],
    danmakuPool: ['幽闭牛逼症发作！', '快打断它嚼口香糖！', '棘背龙形态启动！'],
    lore: '参透哈气第一公式的「耳听吴」守根道祖。钻遮挡物无敌、残血淡定嚼口香糖、见洗澡水则暴走化棘背龙！',
    memeTags: ['老吴撼地掌', '幽闭牛逼症', '嚼口香糖', '棘背龙'],
    primaryColor: 0xd07d34,
    accentColor: 0xff6b35,
  },
  {
    id: 'banana_silver',
    name: '破防泪海 · 香蕉哭泣魔 & 邪恶银渐层',
    title: '第四回 深夜水果摊',
    subtitle: '表面委屈哭唧唧，背后银层笑嘻嘻',
    rootReward: 'tongue_banana',
    maxHp: 680,
    phase2Threshold: 0.5,
    baseSpeed: 5.2,
    radius: 1.05,
    arena: {
      id: 'banana_market',
      name: '泪水淹没的水果摊',
      radius: 15,
      shape: 'circle',
      floorColor: 0x1c2530,
      accentColor: 0xf4d33c,
      fogColor: 0x101722,
      fogDensity: 0.017,
      ambientColor: 0xdceeff,
      skyColor: 0x101722,
      overheadCovers: [],
      truckLanes: [],
    },
    introLines: ['呜呜呜工资发不下来啦——！（背后银渐层：桀桀桀，再加会儿班嘛～）'],
    danmakuPool: ['打工人破防现场', '引邪恶银渐层踩香蕉皮！', '泪海漫灌啦！'],
    lore: '执掌「舌尝蕉」的双人组合：香蕉猫哭泣甩香蕉皮制造减速泪海，引诱偷袭的邪恶银渐层踩皮打滑即可反杀！',
    memeTags: ['香蕉猫', '邪恶银渐层', '泪海海啸', '香蕉皮反转'],
    primaryColor: 0xf4d33c,
    accentColor: 0x5cc8ff,
  },
  {
    id: 'oiia_cat',
    name: '超频陀螺 · OIIA旋转猫',
    title: '第五回 赛博迪厅',
    subtitle: '万物皆虚，唯旋转永恒',
    rootReward: 'body_oiia',
    maxHp: 720,
    phase2Threshold: 0.5,
    baseSpeed: 6.4,
    radius: 1.0,
    arena: {
      id: 'oiia_club',
      name: 'Psytrance 霓虹舞池',
      radius: 16,
      shape: 'circle',
      floorColor: 0x141224,
      accentColor: 0x7ef7ff,
      fogColor: 0x0b0918,
      fogDensity: 0.015,
      ambientColor: 0xd8f3ff,
      skyColor: 0x0b0918,
      overheadCovers: [],
      truckLanes: [],
    },
    introLines: ['I wake up... O-I-I-A-O-I-I-A!! 哈基米南北绿豆——阿西噶！'],
    danmakuPool: ['转速突破音障了！', '引它去撞霓虹音响柱！', '这BGM太洗脑了救命'],
    lore: '执掌「身本旋」的赛博盲猫奇点：听声辨位开启每秒十圈光速自转，在音响柱前哈气诱撞即可令其头晕停转！',
    memeTags: ['OIIA旋转猫', 'Psytrance', '听声辨位', '超频陀螺'],
    primaryColor: 0x8d8882,
    accentColor: 0x7ef7ff,
  },
  {
    id: 'maodie_truck',
    name: '圆头耄耋残影 × 百吨王大运重卡',
    title: '第六回 白手套院子 × 绝命国道',
    subtitle: '博古架上分高低，绝命国道战大运',
    rootReward: 'mind_truck',
    maxHp: 960,
    phase2Threshold: 0.5,
    baseSpeed: 6.6,
    radius: 1.25,
    arena: {
      id: 'white_gloves_highway',
      name: '白手套院子 × 绝命国道',
      radius: 18,
      shape: 'rect',
      halfWidth: 18,
      halfDepth: 16,
      floorColor: 0x221c17,
      accentColor: 0xff3b30,
      fogColor: 0x0f0b0a,
      fogDensity: 0.014,
      ambientColor: 0xffdfb8,
      skyColor: 0x0f0b0a,
      overheadCovers: [],
      truckLanes: [],
    },
    introLines: ['按理来说，你这个级别的基米还无权哈我——但我以为是减速带！'],
    danmakuPool: ['百吨王破墙而入！', '跟我的全险半挂说去吧！', '快放香蕉皮让百吨王打滑！'],
    lore: '终极双阶段决战！先在博古架前通过哈气祖师圆头耄耋的试炼，再以血肉猫躯直面破墙而入的百吨王大运重卡！',
    memeTags: ['圆头耄耋', '博古架', '百吨王大运', '自动吸附大卡车'],
    primaryColor: 0xc2986b,
    accentColor: 0xff3b30,
  },
];

export function getRootConfig(rootId: RootId): RootConfig {
  return ROOT_METADATA.find((r) => r.id === rootId) ?? ROOT_METADATA[0];
}

export function filterEncyclopediaEntries(
  query: string,
  category: MemeCategory = 'all',
): MemeEncyclopediaEntry[] {
  const normalized = query.trim().toLowerCase();
  return MEME_ENCYCLOPEDIA_ENTRIES.filter((entry) => {
    if (category !== 'all' && entry.category !== category) {
      return false;
    }
    if (!normalized) return true;
    const haystack = `${entry.name} ${entry.badge} ${entry.categoryLabel} ${entry.origin} ${entry.catchphrase} ${entry.mechanic}`.toLowerCase();
    return haystack.includes(normalized);
  });
}

export class MemeEncyclopediaModal {
  private container: HTMLDivElement | null = null;
  private listEl: HTMLDivElement | null = null;
  private countEl: HTMLSpanElement | null = null;
  private searchInput: HTMLInputElement | null = null;
  private activeCategory: MemeCategory = 'all';
  private searchQuery = '';
  private openState = false;
  private readonly onCloseCallback?: () => void;

  constructor(onClose?: () => void) {
    this.onCloseCallback = onClose;
  }

  mount(parent: HTMLElement): void {
    if (this.container) return;

    const overlay = document.createElement('div');
    overlay.className = 'hh-modal-backdrop hh-hidden';
    overlay.dataset.interactive = 'true';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', '哈基米屎山图鉴');

    overlay.innerHTML = `
      <div class="hh-modal-panel hh-encyclopedia-panel ink-frame" data-interactive="true">
        <header class="hh-modal-header">
          <div>
            <div class="hh-eyebrow">《哈神话·老悟》官方考据</div>
            <h2 class="meme-title-serif hh-modal-title">📖 哈基米屎山图鉴</h2>
          </div>
          <div class="hh-modal-header-right">
            <span class="hh-pill-count" data-role="count"></span>
            <button type="button" class="hh-btn hh-btn-ghost hh-btn-sm" data-action="close" data-interactive="true">✕ 关闭</button>
          </div>
        </header>
        <div class="hh-encyclopedia-toolbar">
          <div class="hh-tab-bar" data-role="tabs"></div>
          <input
            type="search"
            class="hh-search-input"
            data-role="search"
            data-interactive="true"
            placeholder="搜索梗名、招式或机制（如：大卡车、老吴、幽闭、OIIA…）"
          />
        </div>
        <div class="hh-encyclopedia-grid" data-role="list"></div>
      </div>
    `;

    const tabsEl = overlay.querySelector<HTMLDivElement>('[data-role="tabs"]');
    if (tabsEl) {
      for (const tab of MEME_CATEGORY_TABS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `hh-tab-btn${tab.id === 'all' ? ' is-active' : ''}`;
        btn.dataset.category = tab.id;
        btn.dataset.interactive = 'true';
        btn.textContent = tab.label;
        btn.addEventListener('click', () => {
          this.activeCategory = tab.id;
          this.syncTabButtons(tabsEl);
          this.renderEntries();
        });
        tabsEl.appendChild(btn);
      }
    }

    this.listEl = overlay.querySelector<HTMLDivElement>('[data-role="list"]');
    this.countEl = overlay.querySelector<HTMLSpanElement>('[data-role="count"]');
    this.searchInput = overlay.querySelector<HTMLInputElement>('[data-role="search"]');

    this.searchInput?.addEventListener('input', () => {
      this.searchQuery = this.searchInput?.value ?? '';
      this.renderEntries();
    });

    overlay.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.close();
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        this.close();
      }
    });

    parent.appendChild(overlay);
    this.container = overlay;
    this.renderEntries();
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.container?.classList.remove('hh-hidden');
    this.renderEntries();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.container?.classList.add('hh-hidden');
    this.onCloseCallback?.();
  }

  toggle(): void {
    if (this.openState) {
      this.close();
    } else {
      this.open();
    }
  }

  dispose(): void {
    if (this.container?.parentElement) {
      this.container.parentElement.removeChild(this.container);
    }
    this.container = null;
    this.listEl = null;
    this.countEl = null;
    this.searchInput = null;
    this.openState = false;
  }

  private syncTabButtons(tabsEl: HTMLElement): void {
    const buttons = tabsEl.querySelectorAll<HTMLButtonElement>('.hh-tab-btn');
    buttons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.category === this.activeCategory);
    });
  }

  private renderEntries(): void {
    if (!this.listEl) return;
    const filtered = filterEncyclopediaEntries(this.searchQuery, this.activeCategory);
    if (this.countEl) {
      this.countEl.textContent = `收录 ${filtered.length} / ${MEME_ENCYCLOPEDIA_ENTRIES.length} 条`;
    }

    if (filtered.length === 0) {
      this.listEl.innerHTML = `<div class="hh-empty-state">未检索到相关屎山代码词条，试试搜索「老吴」「自动吸附」「百吨王」或「OIIA」。</div>`;
      return;
    }

    this.listEl.innerHTML = filtered
      .map(
        (entry) => `
        <article class="hh-meme-card" data-category="${entry.category}">
          <div class="hh-meme-card-top">
            <h3 class="meme-title-serif hh-meme-name">${escapeHtml(entry.name)}</h3>
            <span class="hh-meme-badge">${escapeHtml(entry.badge)}</span>
          </div>
          <div class="hh-meme-cat">${escapeHtml(entry.categoryLabel)}</div>
          <p class="hh-meme-origin">${escapeHtml(entry.origin)}</p>
          <div class="hh-meme-quote">${escapeHtml(entry.catchphrase)}</div>
          <div class="hh-meme-mech"><strong>游戏机制：</strong>${escapeHtml(entry.mechanic)}</div>
        </article>
      `,
      )
      .join('');
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
