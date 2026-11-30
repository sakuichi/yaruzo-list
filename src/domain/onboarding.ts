// 初めて開いたときに、何を先に出すか（要件 O-1・O-3・O-5）。
export type FirstScreen = 'guide' | 'tutorial' | 'none';

/**
 * shared：共有から開いた（登録を優先し、チュートリアルは次に開いたとき。O-5）
 * installGuide：iPhone の Safari で、ホーム画面追加の案内をまだ見ていない（案内が先。閉じたらチュートリアル。O-1）
 * tutorialDone：チュートリアルを終えたか
 */
export function firstScreen(input: { shared: boolean; installGuide: boolean; tutorialDone: boolean }): FirstScreen {
  if (input.shared) return 'none';
  if (input.installGuide) return 'guide';
  return input.tutorialDone ? 'none' : 'tutorial';
}
