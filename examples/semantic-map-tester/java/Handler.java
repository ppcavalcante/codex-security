import java.nio.file.*;

class Handler {
    void handler() throws Exception {
        String chosen = Ports.choose(System.getenv("FIXTURE"));
        Files.writeString(Path.of("example.txt"), chosen);
    }
}
