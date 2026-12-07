import { pinyin } from 'pinyin-pro'

// pinyin-pro picks the everyday reading of a polyphonic char; these lines need
// the reading the textbook gives. Keys are the line without punctuation.
const FIX = {
  行道迟迟: { 行: 'xíng' },
  载渴载饥: { 载: 'zài' },
  今我来思: { 思: 'sī' },
  此日中流自在行: { 行: 'xíng' },
  朝辞白帝彩云间: { 朝: 'zhāo' },
  今朝更好看: { 朝: 'zhāo' },
  今朝放荡思无涯: { 朝: 'zhāo' },
  我言秋日胜春朝: { 朝: 'zhāo' },
  朝露待日晞: { 朝: 'zhāo' },
  渭城朝雨浥轻尘: { 朝: 'zhāo' },
  卷地风来忽吹散: { 卷: 'juǎn' },
  千里江陵一日还: { 还: 'huán' },
  万里长征人未还: { 还: 'huán' },
  不破楼兰终不还: { 还: 'huán' },
  明月何时照我还: { 还: 'huán' },
  还来就菊花: { 还: 'huán' },
  雪净胡天牧马还: { 还: 'huán' },
  昔时人已没: { 没: 'mò' },
  没在石棱中: { 没: 'mò' },
  少小离家老大回: { 少: 'shào' },
  谁道人生无再少: { 少: 'shào' },
  春种一粒粟: { 种: 'zhòng' },
  梅雪争春未肯降: { 降: 'xiáng' },
  焜黄华叶衰: { 华: 'huā' },
  乡音无改鬓毛衰: { 衰: 'cuī' },
  才了蚕桑又插田: { 了: 'liǎo' },
  绝胜烟柳满皇都: { 都: 'dū' },
  童孙未解供耕织: { 供: 'gōng' },
  我劝天公重抖擞: { 重: 'chóng' },
  嫦娥应悔偷灵药: { 应: 'yīng' },
  应怜屐齿印苍苔: { 应: 'yīng' },
  应知故乡事: { 应: 'yīng' },
  幽人应未眠: { 应: 'yīng' },
  此曲只应天上有: { 应: 'yīng' },
  荷笠带斜阳: { 荷: 'hè' },
  怀君属秋夜: { 属: 'zhǔ' },
}
const PUNCT = /[\p{P}\p{S}\s]/gu

// The line as [{ c: char, p: pinyin }]; punctuation gets an empty pinyin.
export function lineChars(text) {
  const fix = FIX[text.replace(PUNCT, '')] ?? {}
  return pinyin(text, { type: 'all' }).map((x) => ({
    c: x.origin,
    p: x.isZh ? (fix[x.origin] ?? x.pinyin) : '',
  }))
}
