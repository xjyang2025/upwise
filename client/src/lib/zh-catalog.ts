// Simplified Chinese for names the server sends from fixed lists: pet shop items, breeds, rarities, seasons,
// moods, personalities, achievements and daily missions. Keyed by the English text. See zh.ts.
export const ZH_CATALOG: Record<string, string> = {
  // ── pet shop items
  "Alarm clock": "闹钟", "Arched mirror": "拱形镜子", "Autumn wreath": "秋日花环", "Backpack": "背包", "Beagle": "比格犬", "Beanie": "毛线帽",
  "Bell collar": "铃铛项圈", "Beret": "贝雷帽", "Berry bowl": "莓果碗", "Blossom vase": "花瓶", "Blossom": "花开", "Book shelf": "书架", "Bookshelf": "书柜",
  "Bouncy ball": "弹力球", "Bow tie": "领结", "British blue": "英短蓝猫", "Bunting": "彩旗", "Cabinet": "柜子", "Cactus": "仙人掌", "Calico": "三花猫",
  "Candle": "蜡烛", "Cap": "棒球帽", "Celebration cake": "庆祝蛋糕", "Checker tiles": "格子地砖", "Chocolate": "巧克力", "Cinnamon": "肉桂色",
  "Classic window": "经典窗户", "Cloud carpet": "云朵地毯", "Cloud wings": "云朵翅膀", "Cocoa mug": "可可杯", "Comfy armchair": "舒适扶手椅", "Cookie": "饼干",
  "Cork board": "软木板", "Cosy bed": "温馨小床", "Cosy scarf": "暖暖围巾", "Crown": "王冠", "Crunchy carrot": "脆脆胡萝卜", "Crystal mobile": "水晶风铃",
  "Cube storage": "格子收纳柜", "Dalmatian": "斑点狗", "Desk chair": "书桌椅", "Desk lamp": "台灯", "Dresser": "梳妆柜", "Dungarees": "背带裤",
  "Dutch": "荷兰兔", "Explorer globe": "探险家地球仪", "Fairy lights": "星星串灯", "Feather wand": "逗猫棒", "Festive hat": "节日帽", "Festive tree": "节日树",
  "Fireplace": "壁炉", "Fish snack": "小鱼零食", "Floor cushion": "地垫坐垫", "Floor lamp": "落地灯", "Flower clip": "花朵发夹", "Flower crown": "花冠",
  "Garden lawn": "花园草坪", "Globe": "地球仪", "Golden retriever": "金毛寻回犬", "Graduation cap": "学士帽", "Halfway trophy": "半程奖杯",
  "Hanging pothos": "吊挂绿萝", "Headphones": "耳机", "Heart frame": "爱心相框", "Hero cape": "英雄披风", "Honey boards": "蜂蜜色地板", "Hoodie": "连帽衫",
  "Husky": "哈士奇", "Kite": "风筝", "Lanterns": "灯笼", "Lavender stripes": "薰衣草条纹", "Leafy plant": "绿叶盆栽", "Lilac": "淡紫色", "Loveseat": "双人沙发",
  "Mint gingham": "薄荷格纹", "Monstera": "龟背竹", "Orange tabby": "橘猫", "Party hat": "派对帽", "Peach dots": "蜜桃圆点", "Pendant lamp": "吊灯",
  "Planet poster": "星球海报", "Plant shelf": "植物架", "Plush buddy": "毛绒玩偶", "Potted cactus": "盆栽仙人掌", "Pumpkin hat": "南瓜帽", "Pumpkin patch": "南瓜田",
  "Raincoat": "雨衣", "Rainy round window": "雨天圆窗", "Rice ball": "饭团", "Robe": "睡袍", "Round glasses": "圆框眼镜", "Round rug": "圆形地毯",
  "Round window": "圆窗", "Shiba": "柴犬", "Siamese": "暹罗猫", "Side table": "边桌", "Snow buddy": "小雪人", "Snow globe": "水晶球", "Snow white": "雪白色",
  "Snowflake jumper": "雪花毛衣", "Snowy arched window": "雪景拱窗", "Sofa": "沙发", "Space suit": "宇航服", "Stack of books": "一摞书", "Star badge": "星星徽章",
  "Star lamp": "星星灯", "Star rug": "星星地毯", "Starry night": "星空", "Straw hat": "草帽", "Streak medal": "连续奖牌", "Streak shield": "连续护盾",
  "Striped jumper": "条纹毛衣", "Striped rug": "条纹地毯", "Striped runner": "条纹长地毯", "Study desk": "书桌", "Sunflower": "向日葵", "Sunglasses": "太阳镜",
  "Sunny window": "阳光窗户", "Sunset shutters": "夕阳百叶窗", "TV stand": "电视柜", "Tall bookshelf": "高书架", "Toy basket": "玩具篮", "Toy box": "玩具箱",
  "Tuxedo": "燕尾服", "Twinkly tree": "闪闪树", "Wall clock": "挂钟", "Wardrobe": "衣橱", "Welcome sign": "欢迎牌", "Window with curtains": "带窗帘的窗户",
  "Winter wreath": "冬日花环", "Wizard hat": "巫师帽", "Wooden chair": "木椅", "Yarn ball": "毛线球",
  // breeds (shown from the breed code, e.g. cat_ginger → "Ginger")
  "Tabby": "虎斑", "Grey": "灰色", "Golden": "金毛", "Snow": "雪白",
  // ── rarity and seasons
  "common": "普通", "rare": "稀有", "epic": "史诗", "legendary": "传说", "autumn": "秋季", "festival": "节日", "spring": "春季", "winter": "冬季",
  // ── species, moods and personalities
  "Cat": "猫", "Dog": "狗", "Rabbit": "兔子",
  "sleeping": "在睡觉", "tired": "累了", "hungry": "饿了", "lonely": "有点孤单", "cheerful": "很开心", "content": "很满足",
  "calm": "沉稳", "curious": "好奇", "playful": "爱玩", "brave": "勇敢",
  "Always happy to see you": "见到你总是很开心", "Loves new things to learn": "喜欢学新东西", "Patient and gentle": "耐心又温柔", "Full of energy": "精力充沛", "Never gives up": "从不放弃",
  // ── achievements
  "First hand-in": "第一次提交", "Submit your first homework.": "提交你的第一份作业。", "Early bird": "早起的鸟儿", "Submit homework more than a day before it's due.": "在截止前一天以上提交作业。",
  "Week warrior": "一周勇士", "Learn 7 days in a row.": "连续学习 7 天。", "Unstoppable": "势不可挡", "Learn 30 days in a row.": "连续学习 30 天。",
  "Flawless": "完美无瑕", "Get full marks on an activity.": "在一个练习中拿满分。", "Star student": "明星学生", "Get full marks on 5 activities.": "在 5 个练习中拿满分。",
  "Practice makes progress": "熟能生巧", "Complete 10 activities.": "完成 10 个练习。", "Learn from mistakes": "从错误中学习", "Master 10 cards in your mistake notebook.": "掌握错题本中的 10 张卡片。",
  "On the rise": "节节高升", "Improve a topic score by 20 points or more.": "把一个主题的分数提高 20 分以上。", "Halfway hero": "半程英雄", "Complete half the work in a course.": "完成一门课程一半的作业。",
  "Wordsmith": "文字高手", "Submit a timed essay.": "提交一篇限时作文。",
  // ── daily missions (default labels; admins can rename them)
  "Finish 1 practice activity": "完成 1 个练习", "Work on your homework": "做作业", "Review 3 cards in your mistake notebook": "复习错题本中的 3 张卡片", "Feed and play with your pet": "喂宠物并陪它玩",
  "Tick off a planner task": "完成一个学习计划任务",
};
