import { requestClient } from '#/shared/api/request';

export namespace EducationWrongQuestionApi {
  export interface WrongQuestion {
    id: number;
    studentId: number;
    questionId: number;
    /** 题目内容（后端联表返回） */
    questionTitle?: string;
    knowledgeId: number;
    studentAnswer: string;
    /** 正确答案（后端联表返回） */
    correctAnswer?: string;
    correctTimes: number;
  }
}

async function getWrongQuestionsByStudent(studentId: number) {
  return requestClient.get<EducationWrongQuestionApi.WrongQuestion[]>(
    '/api/education/wrong-question/student',
    { params: { studentId } },
  );
}

async function createWrongQuestion(
  data: Omit<EducationWrongQuestionApi.WrongQuestion, 'id'>,
) {
  return requestClient.post('/api/education/wrong-question', data);
}

async function updateWrongQuestion(
  id: number,
  data: Partial<EducationWrongQuestionApi.WrongQuestion>,
) {
  return requestClient.put(`/api/education/wrong-question/${id}`, data);
}

async function deleteWrongQuestion(id: number) {
  return requestClient.delete(`/api/education/wrong-question/${id}`);
}

export {
  createWrongQuestion,
  deleteWrongQuestion,
  getWrongQuestionsByStudent,
  updateWrongQuestion,
};
