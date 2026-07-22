import { Room, RoomCreate, RoomUpdate } from "../types/MealPlanTypes";
import { BaseAPI } from "./baseAPI";

class RoomsAPI extends BaseAPI {
    async createRoom(room: RoomCreate): Promise<Room> {
        return this.request<Room>('/room', {
            method: 'POST',
            body: JSON.stringify(room),
        });
    }

    async getRooms(): Promise<Room[]> {
        return this.request<Room[]>('/rooms/');
    }

    async getRoom(roomId: number): Promise<Room> {
        return this.request<Room>(`/room/${roomId}`);
    }

    // PUT is a partial update — see RoomUpdate for null-vs-omit semantics
    // (send `parent_id: null` to reparent to top level).
    async updateRoom(roomId: number, room: RoomUpdate): Promise<Room> {
        return this.request<Room>(`/room/${roomId}`, {
            method: 'PUT',
            body: JSON.stringify(room),
        });
    }

    // Backend detaches the room's pantry items (room_id → null) and reparents
    // child rooms to the deleted room's parent in the same transaction.
    async deleteRoom(roomId: number): Promise<Room> {
        return this.request<Room>(`/room/${roomId}`, {
            method: 'DELETE',
        });
    }
}

export const roomsAPI = new RoomsAPI();
