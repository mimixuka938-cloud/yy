/** Multi-class state edits: never leave another class mutated after a failed save. */
export function canEditClassRoster(state, classId) {
  const game = state?.sessions?.[classId];
  return !game || (game.phase === 'idle' && !game.turn && !game.pendingDraw);
}
/** Switching classrooms is lightweight even with many large saved game histories. */
export function selectClassSafely(state, classId, save) {
  if (!state?.classes?.some(c=>c.id===classId)) throw new Error('Không tìm thấy lớp học cần chuyển.');
  if (typeof save!=='function') throw new Error('Chưa có chức năng lưu dữ liệu.');
  if (state.selectedClassId===classId) return true;
  const previous=state.selectedClassId;
  state.selectedClassId=classId;
  try {
    if (save()) return true;
  } catch (error) {
    state.selectedClassId=previous;
    throw error;
  }
  state.selectedClassId=previous;
  return false;
}
export function applyClassChange(state, change, save) {
  if (!state || !Array.isArray(state.classes) || typeof change !== 'function' || typeof save !== 'function')
    throw new Error('Thao tác lớp không hợp lệ.');
  const previous = {
    classes: structuredClone(state.classes),
    sessions: structuredClone(state.sessions),
    selectedClassId: state.selectedClassId,
    kttx: structuredClone(state.kttx)
  };
  const rollback = () => {
    state.classes = previous.classes;
    state.sessions = previous.sessions;
    state.selectedClassId = previous.selectedClassId;
    if (previous.kttx === undefined) delete state.kttx;
    else state.kttx = previous.kttx;
  };
  try {
    change(state);
    if (save()) return true;
  } catch (error) {
    rollback();
    throw error;
  }
  rollback();
  return false;
}
