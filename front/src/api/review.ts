import client from './client'
import { endpoints } from './endpoints'
import type { ApiResponse, ReviewDoneData, ReviewListData, ReviewQuality, ReviewQuestion } from '../types/api'

export const reviewApi = {
  today: async () => {
    const res = await client.get<ApiResponse<ReviewListData>>(endpoints.reviewToday)
    return res.data.data
  },

  markDone: async (noteId: string, quality: ReviewQuality = 'good') => {
    const res = await client.post<ApiResponse<ReviewDoneData>>(endpoints.reviewDone(noteId), { quality })
    return res.data.data
  },

  getQuestion: async (noteId: string) => {
    const res = await client.get<ApiResponse<ReviewQuestion>>(endpoints.reviewQuestion(noteId))
    return res.data.data
  },
}
