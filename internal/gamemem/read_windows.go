package gamemem

import (
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

const gameExecutable = "StarCitizen.exe"

// workingSet cherche le jeu dans la liste des processus que tient Windows, la
// même que celle du Gestionnaire des tâches.
func workingSet() uint64 { return workingSetOf(gameExecutable) }

func workingSetOf(exe string) uint64 {
	size := uint32(1 << 20)
	for range 5 { // la liste peut grandir entre deux appels
		buf := make([]uint64, size/8) // uint64 : tampon aligné comme les structures
		var need uint32
		err := windows.NtQuerySystemInformation(windows.SystemProcessInformation, unsafe.Pointer(&buf[0]), size, &need)
		if err == windows.STATUS_INFO_LENGTH_MISMATCH {
			size = max(need, size) + 64<<10
			continue
		}
		if err != nil {
			return 0
		}
		return find(buf, exe)
	}
	return 0
}

// find parcourt les processus rendus par Windows, chacun donnant la place du suivant.
func find(buf []uint64, exe string) uint64 {
	end := uintptr(len(buf)) * 8
	var most uint64
	for off := uintptr(0); off+unsafe.Sizeof(windows.SYSTEM_PROCESS_INFORMATION{}) <= end; {
		p := (*windows.SYSTEM_PROCESS_INFORMATION)(unsafe.Add(unsafe.Pointer(&buf[0]), off))
		if p.ImageName.Buffer != nil && strings.EqualFold(p.ImageName.String(), exe) {
			most = max(most, uint64(p.WorkingSetSize))
		}
		if p.NextEntryOffset == 0 {
			break
		}
		off += uintptr(p.NextEntryOffset)
	}
	return most
}
