package com.inmo3d.capture.domain.capture

import kotlin.math.floor

data class GridCell(val gx: Int, val gz: Int)

data class RoomAnchor(
    val roomId: String,
    val label: String,
    val doorwayPose: Pose6Dof?,
    val timestampNs: Long
)

/**
 * Tracks modular room transitions anchored at doorways (minimizing drift)
 * and builds a lightweight 0.5 m spatial coverage grid for the UI overlay.
 */
class RoomCoverageTracker(private val cellSizeMeters: Double = 0.5) {
    private val coveredCells = LinkedHashSet<GridCell>()
    private val rooms = mutableListOf<RoomAnchor>()

    init {
        rooms.add(
            RoomAnchor(
                roomId = "room-1",
                label = "Sala",
                doorwayPose = null,
                timestampNs = 0L
            )
        )
    }

    fun currentRoom(): RoomAnchor = rooms.last()

    fun roomCount(): Int = rooms.size

    fun allRooms(): List<RoomAnchor> = rooms.toList()

    fun markNewRoom(
        doorwayPose: Pose6Dof?,
        timestampNs: Long,
        customLabel: String? = null
    ): RoomAnchor {
        val nextIdx = rooms.size + 1
        val label = customLabel?.trim()?.takeIf { it.isNotEmpty() } ?: "Habitación $nextIdx"
        val anchor = RoomAnchor(
            roomId = "room-$nextIdx",
            label = label,
            doorwayPose = doorwayPose,
            timestampNs = timestampNs
        )
        rooms.add(anchor)
        return anchor
    }

    fun renameCurrentRoom(newLabel: String) {
        val clean = newLabel.trim()
        if (clean.isEmpty() || rooms.isEmpty()) return
        val last = rooms.last()
        rooms[rooms.lastIndex] = last.copy(label = clean)
    }

    fun recordPosition(position: Vector3) {
        val gx = floor(position.x / cellSizeMeters).toInt()
        val gz = floor(position.z / cellSizeMeters).toInt()
        coveredCells.add(GridCell(gx, gz))
    }

    fun coveredCellsSnapshot(): Set<GridCell> = coveredCells.toSet()

    fun reset() {
        coveredCells.clear()
        rooms.clear()
        rooms.add(
            RoomAnchor(
                roomId = "room-1",
                label = "Sala",
                doorwayPose = null,
                timestampNs = 0L
            )
        )
    }
}
