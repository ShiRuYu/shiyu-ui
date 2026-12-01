import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestMock = vi.hoisted(() => ({
  delete: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
}));

vi.mock('#/shared/api/request', () => ({
  requestClient: requestMock,
}));

import {
  completeReview,
  createAdminExam,
  createChapter,
  createCourse,
  createQuestion,
  createResource,
  createReview,
  createStudent,
  createStudyRecord,
  createSubject,
  createTextbook,
  createWrongQuestion,
  deleteAdminExam,
  deleteChapter,
  deleteCourse,
  deleteQuestion,
  deleteResource,
  deleteReview,
  deleteStudent,
  deleteSubject,
  deleteTextbook,
  deleteWrongQuestion,
  getAbilityRadar,
  getAdminExamById,
  getAdminExamList,
  getAllQuestions,
  getAvailableExams,
  getChapterKnowledgeIds,
  getChapterOptions,
  getChaptersByTextbook,
  getChapterTree,
  getCourseList,
  getExamBySubject,
  getExamPaper,
  getExamResult,
  getOverview,
  getPlansByStudent,
  getQuestionBySubjectGrade,
  getQuestionOptions,
  getResourceList,
  getReviewsByStatus,
  getStudentList,
  getStudentOptions,
  getStudyRecords,
  getStudyRecordsByKnowledge,
  getSubjectList,
  getSubjectOptions,
  getTextbookList,
  getTextbookOptions,
  getTodayReviews,
  getTodayTasks,
  getTrend,
  getWeakPoints,
  getWrongQuestionsByStudent,
  replaceChapterKnowledgeIds,
  startExamAttempt,
  startLearning,
  submitExamAttempt,
  updateChapter,
  updateCourse,
  updateQuestion,
  updateResource,
  updateReview,
  updateStudent,
  updateSubject,
  updateTextbook,
  updateWrongQuestion,
} from '../index';

describe('education feature transport facades', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requestMock.get.mockResolvedValue({ items: [] });
    requestMock.post.mockResolvedValue({});
  });

  it('sends student exam answers to the owned attempt and loads its result', async () => {
    await getAvailableExams(2, 9, 'MATH');
    await getExamPaper(12);
    await startExamAttempt(12);
    await submitExamAttempt(55, [{ questionId: 3, answer: 'B' }]);
    await getExamResult(55);

    expect(requestMock.get).toHaveBeenCalledWith(
      '/api/education/exam/available',
      { params: { pageNum: 2, pageSize: 9, subjectCode: 'MATH' } },
    );
    expect(requestMock.get).toHaveBeenCalledWith(
      '/api/education/exam/12/paper',
    );
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/education/exam/12/attempts',
    );
    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/education/exam/attempts/55/submit',
      { answers: [{ questionId: 3, answer: 'B' }] },
    );
    expect(requestMock.get).toHaveBeenCalledWith(
      '/api/education/exam/attempts/55',
    );
  });

  it('keeps chapter calls tenant-scoped to the education API', async () => {
    await createChapter({
      textbookId: 3,
      parentId: null,
      name: 'Algebra',
      chapterOrder: 1,
    } as any);

    expect(requestMock.post).toHaveBeenCalledWith(
      '/api/education/chapter',
      expect.objectContaining({ textbookId: 3, name: 'Algebra' }),
    );
  });

  it('uses canonical REST collection and item routes for education resources', async () => {
    await getCourseList();
    await createCourse({} as any);
    await updateCourse(12, {});
    await deleteCourse(12);

    expect(requestMock.get).toHaveBeenCalledWith('/api/education/course', {
      params: { pageNum: 1, pageSize: 10 },
    });
    expect(requestMock.post).toHaveBeenCalledWith('/api/education/course', {});
    expect(requestMock.put).toHaveBeenCalledWith(
      '/api/education/course/12',
      {},
    );
    expect(requestMock.delete).toHaveBeenCalledWith('/api/education/course/12');
  });

  it('does not turn a missing textbook into a zero-id request', async () => {
    await expect(getChapterOptions()).resolves.toEqual([]);
    expect(requestMock.get).not.toHaveBeenCalled();
  });

  it('maps question options through the facade', async () => {
    requestMock.get.mockResolvedValueOnce({
      items: [
        { id: 1, title: 'Linear equations' },
        { id: 2, title: 'Quadratic equations' },
      ],
    });

    await expect(getQuestionOptions()).resolves.toEqual([
      { id: 1, title: 'Linear equations' },
      { id: 2, title: 'Quadratic equations' },
    ]);
    expect(requestMock.get).toHaveBeenCalledWith('/api/education/question', {
      params: { pageNum: 1, pageSize: 1000 },
    });
  });

  it('covers education query and lifecycle facades explicitly', async () => {
    requestMock.get.mockImplementation((url: string) =>
      url.includes('/chapter/textbook')
        ? Promise.resolve([])
        : Promise.resolve({
            items: [{ id: 1, name: 'Ada', code: 'MATH', studentNo: 'S1' }],
            total: 1,
          }),
    );
    const payload = {} as any;

    await getOverview(1);
    await getAbilityRadar(1, 2);
    await getWeakPoints(1);
    await getTrend(1);
    await getStudyRecords(1);
    await getStudyRecordsByKnowledge(1, 2);
    await createStudyRecord(payload);

    await getChaptersByTextbook(2);
    await getChapterTree(2);
    await createChapter(payload);
    await updateChapter(1, payload);
    await deleteChapter(1);
    await getChapterKnowledgeIds(1);
    await replaceChapterKnowledgeIds(1, [2, 3]);
    await getChapterOptions(2);

    await getCourseList();
    await createCourse(payload);
    await updateCourse(1, payload);
    await startLearning(1, 2);
    await deleteCourse(1);

    await getExamBySubject('MATH');
    await getAdminExamList();
    await getAdminExamById(1);
    await createAdminExam(payload);
    await deleteAdminExam(1);

    await getAllQuestions();
    await getQuestionBySubjectGrade('MATH', 7);
    await createQuestion(payload);
    await updateQuestion(1, payload);
    await deleteQuestion(1);
    await getQuestionOptions();

    await getPlansByStudent(2);
    await getTodayTasks(2);
    await getTodayReviews(2);
    await getReviewsByStatus(2, 1);
    await createReview(payload);
    await updateReview(1, payload);
    await deleteReview(1);
    await completeReview(1, payload);

    await getResourceList();
    await createResource(payload);
    await updateResource(1, payload);
    await deleteResource(1);

    await getStudentList();
    await createStudent(payload);
    await updateStudent(1, payload);
    await deleteStudent(1);
    await getStudentOptions();

    await getSubjectList();
    await createSubject(payload);
    await updateSubject(1, payload);
    await deleteSubject(1);
    await getSubjectOptions();

    await getTextbookList();
    await createTextbook(payload);
    await updateTextbook(1, payload);
    await deleteTextbook(1);
    await getTextbookOptions();

    await getWrongQuestionsByStudent(2);
    await createWrongQuestion(payload);
    await updateWrongQuestion(1, payload);
    await deleteWrongQuestion(1);
    await getChapterOptions();

    expect(requestMock.get).toHaveBeenCalled();
    expect(requestMock.post).toHaveBeenCalled();
  });
});
