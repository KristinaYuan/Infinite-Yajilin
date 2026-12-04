import { makeGrid } from './model.mjs';
import { makeHuman } from './human.mjs';

self.onmessage = ({ data: { size, clues, cells, edges } }) => {
  const human = makeHuman(makeGrid(size), clues);
  self.postMessage({ hint: human.nextAnswerMove(human.answerState(cells, edges), 5) });
};
