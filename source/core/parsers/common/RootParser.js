import AbstractParser from "../AbstractParser";

class RootParser extends AbstractParser {
    build(element) {
        this.parseElement(element);
        if (this.stack[0]) this.stack[0].isRoot = true;
    }
}

export default RootParser;
