import type {
  CreateMemberRequest,
  Member,
  MemberDetail,
  MemberLevel,
  MemberQuery,
  Paginated,
  UpdateMemberLevelRequest,
  UpdateMemberRequest,
} from '@/types'

import { api } from './api'

/** backend: modules/members/members.controller.ts */
export const memberService = {
  async list(query: MemberQuery = {}): Promise<Paginated<Member>> {
    const { data } = await api.get<Paginated<Member>>('/members', { params: query })
    return data
  },
  async get(id: string): Promise<MemberDetail> {
    const { data } = await api.get<MemberDetail>(`/members/${id}`)
    return data
  },
  async create(body: CreateMemberRequest): Promise<Member> {
    const { data } = await api.post<Member>('/members', body)
    return data
  },
  async update(id: string, body: UpdateMemberRequest): Promise<Member> {
    const { data } = await api.patch<Member>(`/members/${id}`, body)
    return data
  },
  async remove(id: string): Promise<void> {
    await api.delete(`/members/${id}`)
  },
  async listLevels(): Promise<MemberLevel[]> {
    const { data } = await api.get<MemberLevel[]>('/member-levels')
    return data
  },
  async updateLevel(id: string, body: UpdateMemberLevelRequest): Promise<MemberLevel> {
    const { data } = await api.patch<MemberLevel>(`/member-levels/${id}`, body)
    return data
  },
}
