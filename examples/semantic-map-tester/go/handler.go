package fixture

import "os"

func handler() {
	chosen := choose(os.Getenv("FIXTURE"))
	_ = os.WriteFile("example.txt", []byte(chosen), 0600)
}
